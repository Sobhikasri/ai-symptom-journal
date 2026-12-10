from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from passlib.context import CryptContext
from jose import jwt, JWTError
from jose.exceptions import JWSError
from datetime import datetime, timedelta
from database import SessionLocal
from models import User
from pydantic import BaseModel, EmailStr
import os

SECRET_KEY = os.getenv("SECRET_KEY", "fallback-dev-key")
ALGORITHM = "HS256"

router = APIRouter(prefix="/auth", tags=["authentication"])
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

# This is a helper — reused by all protected endpoints
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def create_access_token(user_id: int) -> str:
    expire = datetime.utcnow() + timedelta(hours=24)
    payload = {"sub": str(user_id), "exp": expire}
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)

# This function is what makes an endpoint "protected"
# Any endpoint that uses Depends(get_current_user) requires a valid token
def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
):
    credentials_exception = HTTPException(
        status_code=401,
        detail="Token is invalid or expired"
    )
    if not isinstance(token, str) or not token.strip():
        raise credentials_exception

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except (JWTError, JWSError, AttributeError, TypeError, ValueError):
        raise credentials_exception

    if not isinstance(payload, dict):
        raise credentials_exception

    sub = payload.get("sub")
    if not isinstance(sub, (int, str)) or isinstance(sub, bool):
        raise credentials_exception

    try:
        user_id = int(sub)
    except (TypeError, ValueError):
        raise credentials_exception

    if user_id <= 0:
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=401, detail="User not found")
    return user



class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    password: str


def _auth_response(token: str, user: User) -> dict:
    return {
        "access_token": token,
        "token_type": "bearer",
        "token": token,
        "user_id": user.id,
        "name": user.name,
    }


@router.post("/register")
def register(data: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.email == data.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    hashed_password = pwd_context.hash(data.password)

    user = User(
        name=data.name,
        email=data.email,
        password_hash=hashed_password
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return _auth_response(token, user)


@router.post("/login")
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    # form_data.username is the email field (OAuth2 standard uses "username")
    user = db.query(User).filter(User.email == form_data.username).first()

    if not user or not pwd_context.verify(form_data.password, user.password_hash):
        raise HTTPException(status_code=400, detail="Wrong email or password")

    token = create_access_token(user.id)
    return _auth_response(token, user)