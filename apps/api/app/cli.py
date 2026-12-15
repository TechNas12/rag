"""Server-side commands, for when nobody can sign in.

python -m app.cli reset-link <username-or-email>
"""

import argparse
import asyncio
import sys

from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import service
from app.auth.schemas import normalise
from app.config import Settings
from app.db import make_engine


async def run(argv: list[str], settings: Settings) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    reset = commands.add_parser("reset-link", help="print a one-hour password reset link")
    reset.add_argument("person", help="username or email")
    arguments = parser.parse_args(argv)

    engine = make_engine(settings.database_url)
    try:
        async with AsyncSession(engine) as db:
            user = await service.find_user(db, str(normalise(arguments.person)))
            if user is None:
                print(f"No account matches {arguments.person}.", file=sys.stderr)
                return 1
            raw, _ = await service.create_reset(db, user)
            await db.commit()
            print(service.reset_url(settings.public_origin, raw))
            return 0
    finally:
        await engine.dispose()


if __name__ == "__main__":
    sys.exit(asyncio.run(run(sys.argv[1:], Settings())))
