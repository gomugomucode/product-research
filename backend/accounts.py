"""Invite-only identities. A session never grants platform-wide access."""
import hashlib
import secrets
from typing import Annotated, Literal
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field, StringConstraints, SecretStr

router = APIRouter()
Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9_-]{0,47}$")]
hasher = PasswordHasher(time_cost=3, memory_cost=32768, parallelism=1)
dummy = hasher.hash(secrets.token_urlsafe(32))


def db():
    from main import connect
    return connect()


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue(conn, account_id):
    token = secrets.token_urlsafe(32)
    conn.execute("DELETE FROM pi_sessions WHERE account_id=%s", (account_id,))
    conn.execute("INSERT INTO pi_sessions(fingerprint,account_id) VALUES (%s,%s)",
                 (digest(token),account_id))
    return {"token": token}


def access(authorization: str = Header(default="")):
    if not authorization.startswith("Bearer "):
        raise HTTPException(401,"Sign in")
    fingerprint = digest(authorization[7:])
    with db() as conn:
        user = conn.execute("""SELECT a.id,a.org,a.username,a.role,a.project
            FROM pi_sessions s JOIN pi_accounts a ON a.id=s.account_id
            WHERE s.fingerprint=%s AND s.expires>now() AND a.active""",(fingerprint,)).fetchone()
    if not user:
        raise HTTPException(401,"Session expired. Please sign in.")
    return {**user,"admin":user["role"]=="owner","orgs":[user["org"]]}


def owner(user=Depends(access)):
    if not user["admin"]:
        raise HTTPException(403,"Workspace owner required")
    return user


class Login(BaseModel):
    org: Slug
    username: Slug
    password: SecretStr = Field(min_length=1,max_length=256)


class Activation(BaseModel):
    invitation: SecretStr = Field(min_length=40,max_length=60)
    password: SecretStr = Field(min_length=15,max_length=256)


class Invite(BaseModel):
    username: Slug
    role: Literal["editor","viewer"]
    project: Slug | None = None


def rate_limit(key):
    with db() as conn:
        row = conn.execute("""INSERT INTO pi_login_limits VALUES (%s,1,now()+interval '10 minutes')
            ON CONFLICT(fingerprint) DO UPDATE SET
              attempts=CASE WHEN pi_login_limits.until_at<=now() THEN 1 ELSE pi_login_limits.attempts+1 END,
              until_at=CASE WHEN pi_login_limits.until_at<=now() THEN now()+interval '10 minutes'
                            ELSE pi_login_limits.until_at END RETURNING attempts""",(digest(key),)).fetchone()
        if secrets.randbelow(50)==0:
            conn.execute("DELETE FROM pi_login_limits WHERE until_at<=now()")
    if row["attempts"]>10:
        raise HTTPException(429,"Too many attempts. Try again in ten minutes.")


@router.post("/login")
def login(body:Login):
    key=body.org+"/"+body.username
    rate_limit(key)
    with db() as conn:
        row=conn.execute("""SELECT id,password_hash FROM pi_accounts
            WHERE org=%s AND username=%s AND active AND password_hash IS NOT NULL""",
            (body.org,body.username)).fetchone()
        try:
            hasher.verify(row["password_hash"] if row else dummy,body.password.get_secret_value())
        except VerificationError:
            raise HTTPException(401,"Invalid workspace, username or password.") from None
        if not row or not conn.execute("""SELECT id FROM pi_accounts
            WHERE id=%s AND active AND password_hash=%s FOR UPDATE""",
            (row["id"],row["password_hash"])).fetchone():
            raise HTTPException(401,"Invalid credentials")
        conn.execute("DELETE FROM pi_login_limits WHERE fingerprint=%s",(digest(key),))
        return issue(conn,row["id"])


@router.post("/activate")
def activate(body:Activation):
    with db() as conn:
        # Match the account-first lock order used by reset and disable.
        conn.execute("""SELECT a.id FROM pi_accounts a JOIN pi_invites i ON i.account_id=a.id
            WHERE i.fingerprint=%s FOR UPDATE OF a""",(digest(body.invitation.get_secret_value()),))
        invite=conn.execute("""DELETE FROM pi_invites WHERE fingerprint=%s AND expires>now()
            RETURNING account_id""",(digest(body.invitation.get_secret_value()),)).fetchone()
        if not invite:
            raise HTTPException(400,"The invitation is invalid, expired or already used.")
        account=conn.execute("""UPDATE pi_accounts SET password_hash=%s WHERE id=%s
            AND active AND password_hash IS NULL RETURNING id""",
            (hasher.hash(body.password.get_secret_value()),invite["account_id"])).fetchone()
        if not account:
            raise HTTPException(400,"Invitation unavailable")
        return issue(conn,account["id"])


@router.post("/logout")
def logout(authorization:str=Header(default="")):
    with db() as conn:
        conn.execute("DELETE FROM pi_sessions WHERE fingerprint=%s",
                     (digest(authorization.removeprefix("Bearer ")),))
    return {"signed_out":True}


def new_invite(conn, org, username, role, project=None):
    token=secrets.token_urlsafe(32)
    if project and not conn.execute("SELECT 1 FROM bi_projects WHERE org=%s AND slug=%s",
                                    (org,project)).fetchone():
        raise HTTPException(404,"Unknown project")
    account=conn.execute("""INSERT INTO pi_accounts(org,username,role,project) VALUES (%s,%s,%s,%s)
        ON CONFLICT(org,username) DO NOTHING RETURNING id""",(org,username,role,project)).fetchone()
    if not account:
        raise HTTPException(409,"Username already assigned in this workspace")
    conn.execute("INSERT INTO pi_invites(fingerprint,account_id) VALUES (%s,%s)",(digest(token),account["id"]))
    return {"invitation":token}


@router.post("/invite")
def invite(body:Invite,user=Depends(owner)):
    with db() as conn:
        return new_invite(conn,user["org"],body.username,body.role,body.project)


@router.get("/members")
def members(user=Depends(owner)):
    with db() as conn:
        return conn.execute("""SELECT a.id,a.username,a.role,a.project,
            CASE WHEN NOT a.active THEN 'Disabled' WHEN a.password_hash IS NOT NULL THEN 'Active'
            WHEN i.expires>now() THEN 'Invited' ELSE 'Expired' END AS state
            FROM pi_accounts a LEFT JOIN pi_invites i ON i.account_id=a.id
            WHERE a.org=%s ORDER BY a.username""",(user["org"],)).fetchall()


@router.post("/members/{account_id}/{action}")
def manage(account_id:int,action:Literal["disable","reset"],user=Depends(owner)):
    with db() as conn:
        account=conn.execute("""UPDATE pi_accounts SET active=%s,password_hash=NULL
            WHERE org=%s AND id=%s AND role<>'owner' RETURNING id""",
            (action=="reset",user["org"],account_id)).fetchone()
        if not account:
            raise HTTPException(404,"Member unavailable")
        conn.execute("DELETE FROM pi_sessions WHERE account_id=%s",(account_id,))
        conn.execute("DELETE FROM pi_invites WHERE account_id=%s",(account_id,))
        if action=="disable":
            return {"disabled":True}
        token=secrets.token_urlsafe(32)
        conn.execute("INSERT INTO pi_invites(fingerprint,account_id) VALUES (%s,%s)",(digest(token),account_id))
        return {"invitation":token}
