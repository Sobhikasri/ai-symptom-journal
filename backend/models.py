from sqlalchemy import Column, Integer, Float, String, Text, ForeignKey, TIMESTAMP
from sqlalchemy.sql import func
from database import Base

# USERS TABLE
class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100))
    email = Column(String(100), unique=True)
    password_hash = Column(String(255))
    created_at = Column(TIMESTAMP, server_default=func.now())


# SYMPTOM LOGS TABLE
class SymptomLog(Base):
    __tablename__ = "symptom_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),nullable=False,index=True)
    mood = Column(Integer)
    sleep_hours = Column(Float)
    stress_level = Column(Integer)
    energy_level = Column(Integer)
    notes = Column(Text)
    created_at = Column(TIMESTAMP, server_default=func.now())


# VITALS TABLE
class Vital(Base):
    __tablename__ = "vitals"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),nullable=False,index=True)
    heart_rate = Column(Integer)
    blood_pressure_sys = Column(Integer)
    blood_pressure_dia = Column(Integer)
    weight = Column(Float)
    recorded_at = Column(TIMESTAMP, server_default=func.now())


# ANOMALY FLAGS TABLE
class AnomalyFlag(Base):
    __tablename__ = "anomaly_flags"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"),nullable=False,index=True)
    feature = Column(String(100))
    score = Column(Float)
    description = Column(Text)
    flagged_at = Column(TIMESTAMP, server_default=func.now())