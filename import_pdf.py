import json
import sys
from pathlib import Path

from question_parser import parse_text


def extract_pdf_text(path: Path) -> str:
    try:
        import pymupdf

        doc = pymupdf.open(path)
        try:
            return "\n".join(page.get_text("text", sort=True) for page in doc)
        finally:
            doc.close()
    except Exception:
        try:
            from PyPDF2 import PdfReader

            reader = PdfReader(str(path))
            return "\n".join(page.extract_text() or "" for page in reader.pages)
        except Exception as exc:
            raise RuntimeError(f"无法读取 PDF 文本：{exc}") from exc


def parse_pdf(path: Path, source_name: str | None = None) -> dict:
    source = source_name or path.stem
    text = extract_pdf_text(path)
    questions = parse_text(source, text)
    for index, question in enumerate(questions, start=1):
        question["globalId"] = index
        question["id"] = f"{source}-{question['id']}"
        question["imported"] = True
    return {
        "metadata": {
            "source": source,
            "file": path.name,
            "total": len(questions),
            "typeCounts": {
                key: sum(1 for q in questions if q["type"] == key)
                for key in ["single", "multi", "judge"]
            },
        },
        "questions": questions,
    }


def main() -> None:
    if len(sys.argv) < 2:
        print("usage: python import_pdf.py <pdf> [source-name]", file=sys.stderr)
        raise SystemExit(2)
    path = Path(sys.argv[1]).resolve()
    source_name = sys.argv[2] if len(sys.argv) > 2 else None
    result = parse_pdf(path, source_name)
    print(json.dumps(result["metadata"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
