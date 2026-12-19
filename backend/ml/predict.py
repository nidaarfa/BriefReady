import json
import os
import sys
from pathlib import Path

import joblib


MODEL_INFO = {
    "stage1": {
        "task": "Functional vs. Non-Functional Requirement Classification",
        "algorithm": "TF-IDF + LinearSVC (balanced)",
        "classes": [
            "Functional Requirement",
            "Non-Functional Requirement",
        ],
    },
    "stage2": {
        "task": "Non-Functional Requirement Subtype Classification",
        "algorithm": "TF-IDF + LinearSVC (balanced)",
        "classes": [
            "Security",
            "Performance",
            "Usability",
            "Availability",
            "Operational",
            "Look & Feel",
            "Scalability",
            "Maintainability",
            "Legal",
            "Fault Tolerance",
            "Portability",
            "Generic NFR",
        ],
    },
    "probabilitiesAvailable": False,
}


def clean_text(text: str) -> str:
    s = str(text or "")
    replacements = {
        "\u00e2\u20ac\u2122": "'",
        "\u00e2\u20ac\u02dc": "'",
        "\u00e2\u20ac\u0153": '"',
        "\u00e2\u20ac\u009d": '"',
        "\u00e2\u20ac\u201c": "-",
        "\u00e2\u20ac\u201d": "-",
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
    }
    for bad, good in replacements.items():
        s = s.replace(bad, good)
    return " ".join(s.split()).strip()


def resolve_model_paths():
    env_dir = os.environ.get("ML_MODELS_DIR", "").strip()
    if env_dir:
        models_dir = Path(env_dir)
    else:
        # BriefReady-main/backend/ml/predict.py -> ./models
        models_dir = Path(__file__).resolve().parent / "models"

    stage1_path = models_dir / "stage1_fr_nfr_pipeline.joblib"
    stage2_path = models_dir / "stage2_nfr_subtype_pipeline.joblib"
    return stage1_path, stage2_path


def emit_error(error_code: str, message: str, exit_code: int = 1):
    print(
        json.dumps(
            {
                "success": False,
                "errorCode": error_code,
                "error": message,
            }
        ),
        flush=True,
    )
    sys.exit(exit_code)


def main():
    try:
        raw_stdin = sys.stdin.read()
        payload = json.loads(raw_stdin) if raw_stdin.strip() else {}
    except Exception:
        emit_error("INVALID_INPUT", "Could not parse JSON input for ML classification.", 1)

    if isinstance(payload.get("texts"), list):
        raw_texts = payload["texts"]
    elif isinstance(payload.get("text"), str):
        raw_texts = [payload["text"]]
    else:
        emit_error("INVALID_INPUT", "Expected 'text' or 'texts' in JSON input.", 1)

    cleaned_texts = [clean_text(t) for t in raw_texts]
    if not cleaned_texts or any(len(t) == 0 for t in cleaned_texts):
        emit_error("INVALID_INPUT", "Requirement text must not be empty.", 1)

    stage1_path, stage2_path = resolve_model_paths()
    if not stage1_path.is_file() or not stage2_path.is_file():
        emit_error(
            "MODEL_NOT_FOUND",
            "Trained ML model files were not found on the server.",
            2,
        )

    try:
        stage1_pipe = joblib.load(stage1_path)
        stage2_pipe = joblib.load(stage2_path)
    except Exception:
        emit_error("MODEL_LOAD_ERROR", "Failed to load trained ML model pipelines.", 3)

    try:
        stage1_preds = list(stage1_pipe.predict(cleaned_texts))
        nfr_indices = [
            idx for idx, label in enumerate(stage1_preds) if label == "Non-Functional Requirement"
        ]

        stage2_map = {}
        if nfr_indices:
            nfr_texts = [cleaned_texts[idx] for idx in nfr_indices]
            nfr_preds = list(stage2_pipe.predict(nfr_texts))
            for idx, subtype in zip(nfr_indices, nfr_preds):
                stage2_map[idx] = str(subtype)

        predictions = []
        for idx, (orig, s1_label) in enumerate(zip(raw_texts, stage1_preds)):
            is_nfr = str(s1_label) == "Non-Functional Requirement"
            predictions.append(
                {
                    "text": str(orig).strip(),
                    "requirementType": str(s1_label),
                    "nfrSubtype": stage2_map.get(idx) if is_nfr else None,
                }
            )

        print(
            json.dumps(
                {
                    "success": True,
                    "predictions": predictions,
                    "modelInfo": MODEL_INFO,
                }
            ),
            flush=True,
        )
    except Exception:
        emit_error("INFERENCE_ERROR", "ML requirement classification failed during inference.", 4)


if __name__ == "__main__":
    main()
