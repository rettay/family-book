import json
from io import BytesIO
from zipfile import ZipFile

from app.models.person import Person
from app.models.relationships import ParentChild
from app.services.genealogy import ancestor_tickets

SUBJECT = "tyler-000-0000-0000-000000000002"
FATHER = "grndpa-00-0000-0000-000000000004"
ROOT = "root-0000-0000-0000-000000000001"
EXPORT = "/api/admin/exports/genealogy/"


async def test_genealogy_workspace(admin_client, seeded_db):
    father = await seeded_db.get(Person, FATHER)
    father.is_living = False
    father.birth_place = "Example Town"
    await seeded_db.commit()
    page = await admin_client.get(f"/research?person_id={SUBJECT}")
    assert EXPORT + SUBJECT in page.text
    assert "genealogy-file" in page.text
    response = await admin_client.get(EXPORT + SUBJECT)
    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]
    with ZipFile(BytesIO(response.content)) as archive:
        assert len(archive.namelist()) == 3
        data = b"".join(archive.read(name) for name in archive.namelist())
        assert b"Tyler" not in data and b"example.com" not in data
        subject = json.loads(archive.read("genealogy/tickets/A-1.json"))
        parent = json.loads(archive.read("genealogy/tickets/A-2.json"))
        assert subject["blocks"] == ["A-2"]
        assert parent["dependsOn"] == ["A-1"]
        assert parent["confidence"] == "unverified"
        assert "Example Town" in parent["summary"]


async def test_genealogy_permissions(member_client, admin_client, seeded_db):
    assert (await member_client.get(EXPORT + SUBJECT)).status_code == 403
    assert "genealogy-file" not in (await member_client.get("/research")).text
    assert (await admin_client.get(EXPORT + ROOT)).status_code == 404
    father = await seeded_db.get(Person, FATHER)
    father.visibility = "hidden"
    await seeded_db.commit()
    assert (await admin_client.get(EXPORT + FATHER)).status_code == 404
    assert len(await ancestor_tickets(seeded_db, SUBJECT)) == 1
    assert "Robert Martin" not in (await member_client.get(f"/research?person_id={FATHER}")).text


async def test_ambiguous_and_cyclic_links(seeded_db):
    other = Person(first_name="Other", last_name="Parent", gender="male")
    seeded_db.add(other)
    await seeded_db.flush()
    link = ParentChild(parent_id=other.id, child_id=SUBJECT)
    seeded_db.add_all([link, ParentChild(parent_id=SUBJECT, child_id=FATHER)])
    await seeded_db.flush()
    assert len(await ancestor_tickets(seeded_db, SUBJECT)) == 1
    link.confidence = "uncertain"
    await seeded_db.flush()
    tickets = await ancestor_tickets(seeded_db, SUBJECT)
    assert [ticket["id"] for ticket in tickets] == ["A-1", "A-2"]
    assert not tickets[-1]["blocks"]
