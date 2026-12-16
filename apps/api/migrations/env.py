from alembic import context
from sqlalchemy import create_engine, pool

import app.auth.models
import app.chat.models
import app.connections.models
import app.documents.index_models
import app.documents.models
import app.spaces.models
import app.synopsis.models  # noqa: F401  these imports register the tables
from app.config import Settings
from app.db import Base

database_url = context.config.attributes.get("database_url") or Settings().database_url
engine = create_engine(database_url, poolclass=pool.NullPool)

with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
