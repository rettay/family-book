"""Print styles: what may be printed, who may print it, and the real engine end to end."""

import json
import shutil
import subprocess
from io import BytesIO
from zipfile import ZipFile

import pytest
from PIL import Image
from sqlalchemy import select

from app.models.audit import AuditLog
from app.models.media import Media
from app.models.person import Person, PersonRole
from app.models.relationships import ParentChild
from app.models.story import Story
from app.services import print_service
from app.services.print_service import (
    ENGINE_DIR,
    STYLES,
    PrintError,
    PrintOptions,
    PrintResult,
    build_print_data,
    print_unavailable,
    story_paragraphs,
)

ROOT = "root-0000-0000-0000-000000000001"
TYLER = "tyler-000-0000-0000-000000000002"
YULIYA = "yuliya-00-0000-0000-000000000003"
ROBERT = "grndpa-00-0000-0000-000000000004"
JANE = "member-00-0000-0000-000000000005"
can_render = pytest.mark.skipif(bool(print_unavailable()), reason=f"needs {print_unavailable()}")


async def family(db, subject=TYLER, **options):
    actor = await db.get(Person, TYLER)
    data = await build_print_data(db, actor, PrintOptions(subject_id=subject, **options))
    by_name = {data.names[key]: person for key, person in data.family["people"].items()}
    return data, by_name


async def change(db, person_id, **values):
    person = await db.get(Person, person_id)
    for key, value in values.items():
        setattr(person, key, value)
    await db.commit()
    return person


async def test_only_staff_can_print(member_client, client, seeded_db):
    assert (await member_client.get("/prints")).status_code == 403
    assert (await member_client.post("/prints", data={"subject_id": TYLER})).status_code == 403
    client.cookies.clear()
    for response in (await client.get("/prints"), await client.post("/prints", data={"subject_id": TYLER})):
        assert response.status_code in {302, 303, 401} and "Tyler" not in response.text
    await change(seeded_db, JANE, role=PersonRole.steward.value)
    assert (await member_client.get("/prints")).status_code == 200


async def test_living_details_never_leave_the_app(seeded_db):
    await change(seeded_db, ROBERT, birth_date="1945-02-03", birth_date_raw="3 Feb 1945", birth_place="Secretville",
                 birth_place_latitude=44.0, birth_place_longitude=9.0, bio="private bio", contact_phone="555-0199",
                 medical_history="private illness", residence_place="12 Hidden Street",
                 place_history=[{"place": "Movedtown", "from_year": "1971"}])
    data, people = await family(seeded_db)
    sent = json.dumps(data.family)
    for private in ("1945", "Secretville", "Movedtown", "1971", "private", "555-0199", "Hidden Street", ROBERT, TYLER):
        assert private not in sent
    assert people["Robert Martin"]["living"] is True


async def test_dates_print_once_someone_has_died(seeded_db):
    await change(seeded_db, ROBERT, is_living=False, birth_date="1920-01-01", birth_date_precision="approximate",
                 birth_date_raw="about 1920", death_date="1999-05-01", death_date_precision="exact")
    _, people = await family(seeded_db, lang="es")
    assert (people["Robert Martin"]["born"], people["Robert Martin"]["died"]) == ("hacia 1920", "1999")
    await change(seeded_db, ROBERT, birth_date_raw="BEF 1920")
    _, people = await family(seeded_db)
    assert people["Robert Martin"]["born"] == "before 1920"
    # Still ticked as living, but born too long ago for that to be right.
    await change(seeded_db, ROBERT, is_living=True, death_date=None, birth_date="1850-01-01", birth_date_raw="1850",
                 birth_date_precision="year")
    data, people = await family(seeded_db)
    assert people["Robert Martin"]["living"] is False
    assert any("110 or more years ago" in note for note in data.notes)


async def test_root_person_is_never_named(seeded_db):
    await change(seeded_db, ROOT, first_name="Luna", last_name="Secretname", birth_last_name="Secretname")
    data, people = await family(seeded_db, ROOT)
    assert "Luna" not in json.dumps(data.family) and "Secretname" not in json.dumps(data.family)
    assert data.family["title"] == people["Our Family"]["given"] == "Our Family"


async def test_hidden_people_leave_a_blank_not_a_gap(seeded_db):
    mother = Person(first_name="Hidden", last_name="Mother", gender="female", visibility="hidden")
    seeded_db.add(mother)
    await seeded_db.flush()
    seeded_db.add(ParentChild(parent_id=mother.id, child_id=TYLER))
    await seeded_db.commit()
    data, people = await family(seeded_db)
    assert "Hidden" not in json.dumps(data.family)
    assert people["Tyler Martin"]["closedParents"] is True
    assert any("1 hidden person was" in note for note in data.notes)
    assert not any("Mother" in note for note in data.notes)


async def test_record_found_needs_a_source(seeded_db):
    _, people = await family(seeded_db)
    assert people["Robert Martin"]["evidence"] == "memory"  # its parent link is "confirmed" only by default
    await change(seeded_db, ROBERT, confidence="confirmed")
    assert (await family(seeded_db))[1]["Robert Martin"]["evidence"] == "memory"
    await change(seeded_db, ROBERT, source_detail="1920 parish register")
    assert (await family(seeded_db))[1]["Robert Martin"]["evidence"] == "record"
    await change(seeded_db, ROBERT, confidence="probable")
    assert (await family(seeded_db))[1]["Robert Martin"]["evidence"] == "memory"


async def test_birth_surnames_and_name_order(seeded_db):
    await change(seeded_db, YULIYA, birth_last_name="Orlova", patronymic="Ivanovna", name_display_order="patronymic")
    data, people = await family(seeded_db, ROOT)
    mother = people["Semesock Yuliya Ivanovna"]
    assert (mother["given"], mother["family"], mother["familyFirst"]) == ("Yuliya Ivanovna", "Orlova", True)
    _, people = await family(seeded_db, ROOT, birth_surnames=False)
    assert people["Semesock Yuliya Ivanovna"]["family"] == "Semesock"


async def test_journeys_come_from_places_lived(seeded_db):
    await change(seeded_db, ROBERT, is_living=False, birth_place="Camogli, Liguria",
                 birth_place_latitude=44.35, birth_place_longitude=9.15,
                 place_history=[{"place": "Boston, MA", "from_year": "1950"}, {"place": "camogli, liguria", "from_year": "1930"},
                                {"place": "Genoa", "from_year": "1947"}, {"place": "Somewhere"}])
    # Another record supplies Boston's position; Genoa has none.
    await change(seeded_db, JANE, burial_place="Boston, MA", burial_place_latitude=42.36, burial_place_longitude=-71.06)
    data, _ = await family(seeded_db, style="crossings")
    assert [(m["from"], m["to"], m["year"]) for m in data.family["moves"]] == [
        ("Camogli", "Genoa", "1947"), ("Genoa", "Boston", "1950")]
    assert set(data.family["places"]) == {"Camogli", "Boston"}
    assert any("without a start year" in note for note in data.notes)
    # The same words saved at two distant places are never guessed between.
    await change(seeded_db, TYLER, residence_place="Boston, MA", residence_place_latitude=52.97, residence_place_longitude=-0.02)
    data, _ = await family(seeded_db, style="crossings")
    assert "Boston" not in data.family["places"]
    assert any("two different locations" in note for note in data.notes)


async def test_two_towns_with_one_name_stay_apart(seeded_db):
    await change(seeded_db, ROBERT, is_living=False, birth_place="Cambridge, England",
                 birth_place_latitude=52.2, birth_place_longitude=0.12,
                 place_history=[{"place": "Cambridge, MA", "from_year": "1950", "place_latitude": 42.37, "place_longitude": -71.1}])
    data, _ = await family(seeded_db, style="crossings")
    assert set(data.family["places"]) == {"Cambridge", "Cambridge, MA"}


async def test_unusable_choices_are_explained(seeded_db):
    for subject, options, words in (
        (ROBERT, {}, "at least one parent"), ("nobody", {}, "who the print is for"),
        (TYLER, {"style": "quarters", "colour": "lemon"}, "colour"), (TYLER, {"style": "../x"}, "Choose a style"),
        (TYLER, {"photo_id": "x"}, "story to go with"), (TYLER, {"story_id": "x"}, "someone on this tree"),
    ):
        with pytest.raises(PrintError, match=words):
            await family(seeded_db, subject, **options)


async def test_stories_respect_living_names(seeded_db):
    story = Story(person_id=ROBERT, title="Bread", body="<div>One&nbsp;day<br><br>Two</div>", author_person_id=TYLER)
    seeded_db.add(story)
    await seeded_db.commit()
    data, _ = await family(seeded_db, story_id=story.id)
    assert data.family["story"]["title"] == "Bread"
    assert data.family["story"]["body"] == ["One day", "Two"]
    with pytest.raises(PrintError, match="living names are turned off"):
        await family(seeded_db, story_id=story.id, living_names=False)


def test_story_text_is_plain():
    assert story_paragraphs("<ul><li>a</li><li>b &amp; c</li></ul><script>x()</script>") == ["a", "b & c"]


async def test_private_photos_are_refused(seeded_db, member_client, tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    steward = await change(seeded_db, JANE, role=PersonRole.steward.value)
    story = Story(person_id=ROBERT, title="t", body="b", author_person_id=TYLER)
    photo = Media(person_id=ROBERT, file_path="p.jpg", media_type="image", visibility="private", uploaded_by=TYLER, title="Private scan")
    seeded_db.add_all([story, photo])
    await seeded_db.commit()
    assert "Private scan" not in (await member_client.get("/prints")).text
    (tmp_path / "media").mkdir()
    Image.new("RGB", (20, 20)).save(tmp_path / "media/p.jpg")
    options = PrintOptions(subject_id=JANE, story_id=story.id, photo_id=photo.id)
    with pytest.raises(PrintError, match="photo could not be opened"):
        await build_print_data(seeded_db, steward, options)
    assert (await build_print_data(seeded_db, await seeded_db.get(Person, TYLER), options)).photo_path


def test_photo_location_is_removed(tmp_path):
    image, exif = Image.new("RGB", (40, 30)), Image.Exif()
    exif.get_ifd(0x8825)[2] = (44.0, 20.0, 0.0)
    exif[0x010F] = "SecretCamera"
    image.save(tmp_path / "in.jpg", exif=exif)
    assert b"SecretCamera" in (tmp_path / "in.jpg").read_bytes()
    print_service._save_photo(str(tmp_path / "in.jpg"), tmp_path / "out.jpg")
    assert b"SecretCamera" not in (tmp_path / "out.jpg").read_bytes()
    assert not Image.open(tmp_path / "out.jpg").getexif()


async def test_faults_are_shown_and_downloads_logged(admin_client, seeded_db, monkeypatch):
    async def fake(data, style):
        return PrintResult({"poster": b"%PDF"}, {"poster": [b"png"]}, ["Poster: <b>overlap</b>"], ["Not drawn: someone (step parent)"])

    monkeypatch.setattr("app.routes.prints.render_print", fake)
    form = {"subject_id": TYLER, "style": "night", "living_names": "true"}
    page = (await admin_client.post("/prints", data=form)).text
    assert "Do not send this to a printer yet" in page and "&lt;b&gt;overlap" in page and "step parent" in page
    response = await admin_client.post("/prints", data={**form, "action": "download"})
    assert "DRAFT" in response.headers["content-disposition"] and "no-store" in response.headers["cache-control"]
    # The list that can reveal an adoption is never in the files that get passed on.
    assert ZipFile(BytesIO(response.content)).namelist() == ["family-print/night-poster.pdf"]
    logs = (await seeded_db.execute(select(AuditLog).where(AuditLog.entity_id == TYLER))).scalars().all()
    assert [log.new_value["format"] for log in logs if log.action == "export"] == ["print"]


async def test_a_server_without_the_tools_says_so(admin_client, monkeypatch):
    monkeypatch.setenv("PRINT_NODE", "no-such-node")
    assert "not set up on this server yet" in (await admin_client.get("/prints")).text
    response = await admin_client.post("/prints", data={"subject_id": TYLER})
    assert response.status_code == 422 and "Node 22" in response.text


@pytest.mark.skipif(not shutil.which("node"), reason="needs Node")
def test_colour_lists_match_the_engine():
    code = "globalThis.document={createElement:()=>({getContext:()=>({})})};const found=[];"
    code += "".join(f"found.push(Object.keys((await import('{(ENGINE_DIR / s).as_uri()}.mjs')).PALETTES));"
                    for s in ("quarters", "night", "crossings"))
    code += "console.log(JSON.stringify(found))"
    found = json.loads(subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, check=True, text=True).stdout)
    assert found == [STYLES[s]["colours"] for s in ("quarters", "night", "crossings")]


@can_render
@pytest.mark.parametrize("style", STYLES)
async def test_real_print(style, admin_client, seeded_db, tmp_path, monkeypatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    (tmp_path / "media").mkdir()
    Image.effect_noise((1800, 2300), 60).convert("RGB").save(tmp_path / "media/p.jpg")
    nasty = "</script><img src=x onerror=document.title=1>"
    await change(seeded_db, ROBERT, is_living=False, first_name=nasty, birth_place="Camogli, Liguria",
                 birth_place_latitude=44.35, birth_place_longitude=9.15, birth_date="1920", death_date="1999")
    story = Story(person_id=ROBERT, title="Bread", body="<div>It rested <b>overnight</b>.</div>", author_person_id=TYLER)
    photo = Media(person_id=ROBERT, file_path="p.jpg", media_type="image", title="At home")
    seeded_db.add_all([story, photo])
    await seeded_db.commit()
    form = {"subject_id": ROOT, "style": style, "colour": STYLES[style]["colours"][-1], "living_names": "true",
            "story_id": story.id, "photo_id": photo.id, "action": "download"}
    response = await admin_client.post("/prints", data=form)
    assert response.status_code == 200, response.text[-3000:]
    assert 'filename="family-print.zip"' in response.headers["content-disposition"]
    with ZipFile(BytesIO(response.content)) as archive:
        assert sorted(archive.namelist()) == [f"family-print/{style}-{k}.pdf" for k in ("cover", "poster", "story")]
        for name, size in (("poster", "1746 x 1314"), ("story", "630 x 810")):
            (tmp_path / "x.pdf").write_bytes(archive.read(f"family-print/{style}-{name}.pdf"))
            info = subprocess.run(["pdfinfo", tmp_path / "x.pdf"], capture_output=True, text=True, check=True).stdout
            assert size in info


def test_the_browser_never_runs_as_root(tmp_path, monkeypatch):
    owners = []
    monkeypatch.setattr(print_service.os, "chown", lambda path, uid, gid: owners.append((path.name, uid)))
    (tmp_path / "family.json").write_text("{}")
    assert print_service._separate_account(tmp_path) == [] or print_service.os.geteuid() == 0
    monkeypatch.setattr(print_service.os, "geteuid", lambda: 0)
    for name in ("", "no-such-account", "root"):
        monkeypatch.setenv("PRINT_USER", name)
        with pytest.raises(PrintError, match="PRINT_USER"):
            print_service._separate_account(tmp_path)
    assert not owners
    monkeypatch.setenv("PRINT_USER", "nobody")
    account = print_service._separate_account(tmp_path)
    assert account[0] == "setpriv" and "--reuid=0" not in account and "--no-new-privs" in account
    assert {name for name, _ in owners} == {tmp_path.name, "family.json"}


def test_images_never_include_private_data():
    ignored = (ENGINE_DIR.parents[3] / ".dockerignore").read_text().splitlines()
    assert {".env", ".env.*", "data/*.db*", "data/media/", "data/backups/"} <= set(ignored)
