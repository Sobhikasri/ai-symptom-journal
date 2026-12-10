from pydantic import BaseModel, Field, model_validator
from typing import Optional

class SymptomCreate(BaseModel):
    mood: int              # 1 to 10
    sleep_hours: float     # example: 7.5
    stress_level: int      # 1 to 10
    energy_level: int      # 1 to 10
    notes: Optional[str] = ""

class VitalCreate(BaseModel):
    heart_rate: int = Field(..., ge=30, le=250)
    blood_pressure_sys: int = Field(..., ge=50, le=300)
    blood_pressure_dia: int = Field(..., ge=30, le=200)
    weight: float = Field(..., ge=1, le=500, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_blood_pressure(self):
        if self.blood_pressure_sys <= self.blood_pressure_dia:
            raise ValueError("Systolic BP must be greater than diastolic BP")
        return self