"""Run from the trusted operator terminal. Never expose this through an HTTP route."""
import argparse
from pydantic import TypeAdapter
from accounts import db, new_invite, Slug


def bootstrap(org,username):
    check=TypeAdapter(Slug)
    check.validate_python(org)
    check.validate_python(username)
    with db() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(hashtext(%s))",("owner/"+org,))
        if conn.execute("SELECT 1 FROM pi_accounts WHERE org=%s",(org,)).fetchone():
            raise SystemExit("Workspace already provisioned")
        return new_invite(conn,org,username,"owner")["invitation"]


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("org")
    parser.add_argument("username")
    args=parser.parse_args()
    print(bootstrap(args.org,args.username))
