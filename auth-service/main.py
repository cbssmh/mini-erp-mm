from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import psycopg2
import psycopg2.errors
import redis
import jwt
import datetime
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from passlib.hash import bcrypt
import os
from contextlib import contextmanager
from fastapi import Request
from fastapi.responses import JSONResponse

MAX_USERNAME = 50          # users.username VARCHAR(50)
MIN_PASSWORD = 8
MAX_PASSWORD_BYTES = 72    # bcrypt ignores everything after 72 bytes

# -------------------------
# 환경 변수
# -------------------------
def required_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value

DB_HOST = os.getenv("DB_HOST", "db")
DB_USER = required_env("DB_USER")
DB_PASSWORD = required_env("DB_PASSWORD")
DB_NAME = required_env("DB_NAME")
JWT_SECRET = required_env("JWT_SECRET")
REDIS_HOST = os.getenv("REDIS_HOST", "redis")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))

# -------------------------
# DB 연결
# -------------------------
def get_db():
    conn = psycopg2.connect(
        host=DB_HOST,
        user=DB_USER,
        password=DB_PASSWORD,
        dbname=DB_NAME,
        connect_timeout=5
    )
    return conn

@contextmanager
def db_cursor():
    """Commit on success, roll back on error, and always close the connection."""
    conn = get_db()
    try:
        with conn, conn.cursor() as cur:
            yield cur
    finally:
        conn.close()

# -------------------------
# Redis 연결
# -------------------------
r = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)

# -------------------------
# FastAPI 기본 설정
# -------------------------
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "auth-service"}

security = HTTPBearer()


def unavailable(request: Request, exc: Exception):
    print(f"Dependency unavailable: {exc}")
    return JSONResponse(status_code=503, content={"detail": "Service temporarily unavailable"})


app.add_exception_handler(psycopg2.OperationalError, unavailable)
app.add_exception_handler(redis.exceptions.ConnectionError, unavailable)

# -------------------------
# 요청 모델
# -------------------------
class RegisterRequest(BaseModel):
    username: str
    password: str

class LoginRequest(BaseModel):
    username: str
    password: str


# -------------------------
# JWT 생성
# -------------------------
def create_token(username: str):
    payload = {
        "username": username,
        "exp": datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=6)
    }
    token = jwt.encode(payload, JWT_SECRET, algorithm="HS256")
    return token


# -------------------------
# 회원가입
# -------------------------
@app.post("/register")
def register(data: RegisterRequest):
    username = data.username
    if not username or username != username.strip() or len(username) > MAX_USERNAME:
        raise HTTPException(status_code=400, detail=f"Username must be 1-{MAX_USERNAME} characters without surrounding spaces")
    if len(data.password) < MIN_PASSWORD or len(data.password.encode()) > MAX_PASSWORD_BYTES:
        raise HTTPException(status_code=400, detail=f"Password must be at least {MIN_PASSWORD} characters and at most {MAX_PASSWORD_BYTES} bytes")

    hashed_pw = bcrypt.hash(data.password)

    try:
        with db_cursor() as cur:
            cur.execute("INSERT INTO users (username, password_hash) VALUES (%s, %s)",
                        (username, hashed_pw))
    except psycopg2.errors.UniqueViolation:
        raise HTTPException(status_code=409, detail="Username already exists")

    return {"message": "Registered successfully."}


# -------------------------
# 로그인
# -------------------------
@app.post("/login")
def login(data: LoginRequest):
    with db_cursor() as cur:
        cur.execute("SELECT password_hash FROM users WHERE username=%s",
                    (data.username,))
        user = cur.fetchone()

    too_long = len(data.password.encode()) > MAX_PASSWORD_BYTES
    if not user or too_long or not bcrypt.verify(data.password, user[0]):
        raise HTTPException(status_code=400, detail="Invalid username or password")

    token = create_token(data.username)

    # Redis 세션 저장
    r.set(f"session:{data.username}", token, ex=21600)

    return {"token": token}


# -------------------------
# 회원 정보 조회
# -------------------------
@app.get("/me")
def me(credentials: HTTPAuthorizationCredentials = Depends(security)):
    token = credentials.credentials

    try:
        decoded = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        username = decoded["username"]

        # Redis에서 세션 확인
        saved_token = r.get(f"session:{username}")
        if saved_token != token:
            raise HTTPException(status_code=403, detail="Session expired")

        return {"username": username}

    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=403, detail="Token expired")

    except Exception:
        raise HTTPException(status_code=403, detail="Invalid token")
