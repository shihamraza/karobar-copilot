"""Amazon Rekognition person detection, CCTV module only (SI-4, FR-RST-4, NFR-SCAL-3).

Returns normalised person boxes [{"x","y","w","h","confidence"}]. Rate-limited per camera.
No face recognition or identification (FR-RST-11): only DetectLabels' "Person" instances.
Mock mode returns whatever `set_mock_people` was given (manual toggle per table in the UI).
Owner: workstream C.
"""
from __future__ import annotations

import logging
import time

from app.config import get_settings

log = logging.getLogger("karobar.rekognition")
_last_call: dict[str, float] = {}
_mock_people: dict[str, list[dict]] = {}


def set_mock_people(camera: str, boxes: list[dict]) -> None:
    _mock_people[camera] = boxes


def detect_people(image_bytes: bytes | None, camera: str = "cam1") -> list[dict] | None:
    s = get_settings()
    now = time.time()
    if now - _last_call.get(camera, 0) < s.rekognition_min_interval_s:
        return None  # rate-limited: caller keeps previous state
    _last_call[camera] = now
    if s.aws_mock or not image_bytes:
        return list(_mock_people.get(camera, []))
    try:
        import boto3

        resp = boto3.client("rekognition", region_name=s.aws_region).detect_labels(
            Image={"Bytes": image_bytes}, MaxLabels=20, MinConfidence=60
        )
        out = []
        for label in resp.get("Labels", []):
            if label.get("Name") == "Person":
                for inst in label.get("Instances", []):
                    bb = inst["BoundingBox"]
                    out.append({"x": bb["Left"], "y": bb["Top"], "w": bb["Width"], "h": bb["Height"],
                                "confidence": inst.get("Confidence", 0)})
        return out
    except Exception:
        log.exception("rekognition failed")
        return None
