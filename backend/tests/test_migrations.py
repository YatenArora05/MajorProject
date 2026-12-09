from __future__ import annotations

import os
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

from app.config import get_settings


def test_initial_migration_upgrade_and_downgrade(monkeypatch: pytest.MonkeyPatch) -> None:
    database_url = os.environ.get("TEST_DATABASE_URL")
    if not database_url:
        pytest.skip("Set TEST_DATABASE_URL to a disposable PostgreSQL database with pgvector installed.")

    schema = f"bidcheck_migration_{uuid4().hex}"
    base_url = make_url(database_url)
    admin_engine = create_engine(base_url)
    with admin_engine.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))

    test_url = base_url.update_query_dict({"options": f"-csearch_path={schema},public"})
    monkeypatch.setenv("DATABASE_URL", test_url.render_as_string(hide_password=False))
    get_settings.cache_clear()
    config = Config(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
    try:
        command.upgrade(config, "head")
        schema_engine = create_engine(test_url)
        try:
            inspector = inspect(schema_engine)
            tables = set(inspector.get_table_names())
            assert "alembic_version" in tables
            assert {"tender", "criterion", "chunk", "criterion_result", "spec_result"} <= tables
            chunk_indexes = {index["name"] for index in inspector.get_indexes("chunk")}
            assert "ix_chunk_tender_bidder" in chunk_indexes
            assert "ix_chunk_embedding_hnsw" in chunk_indexes
        finally:
            schema_engine.dispose()

        command.downgrade(config, "base")
        schema_engine = create_engine(test_url)
        try:
            assert inspect(schema_engine).get_table_names() == []
        finally:
            schema_engine.dispose()
    finally:
        get_settings.cache_clear()
        with admin_engine.begin() as connection:
            connection.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
        admin_engine.dispose()
