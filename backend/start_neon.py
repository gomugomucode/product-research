"""Interactive local launch. Credentials stay in process memory."""
from getpass import getpass
import os
from dotenv import load_dotenv
from psycopg.conninfo import make_conninfo
import uvicorn

if __name__ == "__main__":
    load_dotenv()
    if not os.getenv("DATABASE_URL"):
        os.environ["DATABASE_URL"] = make_conninfo(
            host="ep-patient-scene-bmcieeth.c-18.us-east-1.aws.neon.tech",
            dbname="neondb", user="neondb_owner", sslmode="verify-full",
            sslrootcert="system", password=getpass("Neon neondb_owner password: "))
    if not os.getenv("ANALYTICS_KEY"):
        key = getpass("Choose a private dashboard key (32+ characters): ")
        if len(key) < 32:
            raise SystemExit("Key too short")
        os.environ["ANALYTICS_KEY"] = key
    uvicorn.run("main:app", host="127.0.0.1", port=8000)
