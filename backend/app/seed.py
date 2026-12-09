from sqlalchemy import select

from app.config import get_settings
from app.db.models import User
from app.db.session import SessionLocal

DEFAULT_ADMIN_PASSWORD = "change-me"
COMMON_DEFAULT_PASSWORDS = {
    DEFAULT_ADMIN_PASSWORD,
    "admin",
    "password",
    "changeme",
    "change-this-local-password",
    "replace-with-a-unique-local-password",
}


def seed_admin() -> bool:
    """Create the configured admin once; return False when the account already exists."""
    settings = get_settings()
    email = settings.admin_email.strip().lower()
    password = settings.admin_password
    if not email or not password:
        raise ValueError("ADMIN_EMAIL and ADMIN_PASSWORD must both be set.")
    if settings.app_env != "development" and password.lower() in COMMON_DEFAULT_PASSWORDS:
        raise ValueError("Refusing to seed an admin with a default password outside development.")

    with SessionLocal.begin() as session:
        existing = session.scalar(select(User).where(User.email == email))
        if existing is not None:
            return False
        import bcrypt

        password_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("ascii")
        session.add(User(email=email, full_name="BidCheck Administrator", password_hash=password_hash, role="admin"))
    return True


def main() -> None:
    created = seed_admin()
    print("Admin user created." if created else "Admin user already exists; no changes made.")


if __name__ == "__main__":
    main()
