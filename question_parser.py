import re
from pathlib import Path


QUESTION_RE = re.compile(r"^\s*(\d+)[.．]\s*【(单选题|多选题|判断题)】(.*)$")
CASE_RE = re.compile(r"^\s*【不定项选择题\s*([0-9０-９]+)\s*[-—－]?\s*([^】]*)】(.*)$")
SUBQUESTION_RE = re.compile(
    r"^\s*(?:[（(]\s*(?P<num1>\d+|[一二三四五六七八九十]+)\s*[）)]|(?P<num2>\d+|[一二三四五六七八九十]+)[.．、])\s*(?P<text>.+)"
)
ANSWER_RE = re.compile(r"^\s*(?:[（(]?\d+[）)]?[.．、]?\s*)?【答案】\s*([A-D√×对错正确错误]+)\s*$")
EXPLANATION_RE = re.compile(r"^\s*【解析】\s*(.*)$")
OPTION_RE = re.compile(r"([A-D])[.．、]\s*")


def normalize(text: str) -> str:
    text = text.replace("\ufeff", "")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = text.replace("（ ", "（").replace(" ）", "）")
    text = text.replace("( ", "(").replace(" )", ")")
    return text.strip()


def clean_line(line: str) -> str:
    line = normalize(line)
    if not line:
        return ""
    if re.fullmatch(r"\d+", line):
        return ""
    if "添加微信" in line or "防止断更" in line:
        return ""
    if line.startswith("考前押题"):
        return ""
    return line


def join_lines(lines: list[str]) -> str:
    out = ""
    for raw in lines:
        line = clean_line(raw)
        if not line:
            continue
        if not out:
            out = line
        elif re.match(r"^[，。；：、）)]", line):
            out += line
        elif re.search(r"[\u4e00-\u9fffA-Za-z0-9）)]$", out) and re.match(r"^[\u4e00-\u9fffA-Za-z0-9（(]", line):
            out += line
        else:
            out += "\n" + line
    return out.strip()


def clean_stem(text: str) -> str:
    text = normalize(text)
    text = text.replace("()", "（）")
    text = text.replace("（。）", "（）。").replace("(。)", "（）。")
    text = re.sub(r"（（考）([^。\n]+)。\s*点\s*([^）)]+)）", r"（）\1。（考点 \2）", text)
    text = re.sub(r"（（考点）。\s*([^）)]+)）", r"（）。（考点 \1）", text)
    text = re.sub(r"（（考）。\s*点\s*([^）)]+)）", r"（）。（考点 \1）", text)
    text = re.sub(r"（（考点\s*([^）)]+)）", r"（）。（考点 \1）", text)
    text = re.sub(r"（（表\s*([^）)]+)）", r"（）。（表 \1）", text)
    text = text.replace("（。）（", "（）。（")
    return text.strip()


def split_options(lines: list[str]) -> tuple[str, list[dict[str, str]]]:
    text = join_lines(lines)
    matches = list(OPTION_RE.finditer(text))
    option_starts = [m for m in matches if m.group(1) in "ABCD"]
    if not option_starts:
        return clean_stem(text), []

    starts = []
    found_first = False
    for match in option_starts:
        label = match.group(1)
        if not found_first and label != "A":
            continue
        found_first = True
        starts.append(match)
        if len(starts) == 4:
            break

    if not starts or starts[0].group(1) != "A":
        return clean_stem(text), []

    labels = [match.group(1) for match in starts]
    if labels == ["A", "B", "C", "D"]:
        option_keys = labels
    elif len(starts) == 4:
        option_keys = list("ABCD")
    else:
        option_keys = labels

    question_text = clean_stem(text[: starts[0].start()].strip())
    options = []
    for idx, match in enumerate(starts):
        end = starts[idx + 1].start() if idx + 1 < len(starts) else len(text)
        option_text = text[match.end() : end].strip()
        options.append({"key": option_keys[idx], "text": option_text})

    return question_text, options


def option_type_from_answer(answer: str, declared_type: str) -> str:
    if declared_type == "判断题":
        return "judge"
    if declared_type == "多选题" or len(answer) > 1:
        return "multi"
    return "single"


def is_heading(line: str) -> bool:
    line = clean_line(line)
    if not line:
        return False
    if QUESTION_RE.match(line) or CASE_RE.match(line):
        return True
    return bool(re.match(r"^\s*单多判", line) or line.startswith("不定项-") or "出 题 点" in line)


def parse_standard(source: str, lines: list[str], start: int, end: int, section: str) -> list[dict]:
    questions = []
    i = start
    while i < end:
        match = QUESTION_RE.match(lines[i])
        if not match:
            i += 1
            continue

        number, declared_type, rest = match.groups()
        body_lines = [rest]
        i += 1
        while i < end and not ANSWER_RE.match(lines[i]) and not QUESTION_RE.match(lines[i]) and not CASE_RE.match(lines[i]):
            body_lines.append(lines[i])
            i += 1

        if i >= end or not ANSWER_RE.match(lines[i]):
            continue

        answer = ANSWER_RE.match(lines[i]).group(1)
        i += 1
        explanation_lines = []
        if i < end and EXPLANATION_RE.match(lines[i]):
            explanation_lines.append(EXPLANATION_RE.match(lines[i]).group(1))
            i += 1
            while i < end and not QUESTION_RE.match(lines[i]) and not CASE_RE.match(lines[i]) and not ANSWER_RE.match(lines[i]):
                if is_heading(lines[i]):
                    break
                explanation_lines.append(lines[i])
                i += 1

        question_text, options = split_options(body_lines)
        if declared_type == "判断题" and not options:
            options = [{"key": "√", "text": "正确"}, {"key": "×", "text": "错误"}]
        answer = answer.replace("对", "√").replace("正确", "√").replace("错", "×").replace("错误", "×")

        questions.append(
            {
                "id": f"{source}-P-{len(questions) + 1}",
                "source": source,
                "section": section,
                "number": number,
                "type": option_type_from_answer(answer, declared_type),
                "declaredType": declared_type,
                "stem": question_text,
                "options": options,
                "answer": "".join(sorted(set(answer), key=answer.index)),
                "explanation": join_lines(explanation_lines),
            }
        )
    return questions


def collect_case_answers(lines: list[str]) -> dict[int, dict[str, str]]:
    answers: dict[int, dict[str, str]] = {}
    i = 0
    while i < len(lines):
        match = re.match(r"^\s*(?:[（(]\s*(\d+)\s*[）)]|(\d+))[.．、]?\s*【答案】\s*([A-D√×对错正确错误]+)\s*$", lines[i])
        if not match:
            i += 1
            continue
        no = int(match.group(1) or match.group(2))
        answer = match.group(3).replace("对", "√").replace("正确", "√").replace("错", "×").replace("错误", "×")
        i += 1
        explanation = []
        if i < len(lines) and EXPLANATION_RE.match(lines[i]):
            explanation.append(EXPLANATION_RE.match(lines[i]).group(1))
            i += 1
            while i < len(lines):
                if re.match(r"^\s*(?:[（(]\s*\d+\s*[）)]|\d+)[.．、]?\s*【答案】", lines[i]):
                    break
                if is_heading(lines[i]) or clean_line(lines[i]).startswith("2025 年《"):
                    break
                explanation.append(lines[i])
                i += 1
        answers[no] = {"answer": answer, "explanation": join_lines(explanation)}
    return answers


def looks_like_subquestion(line: str) -> bool:
    line = clean_line(line)
    if not line:
        return False
    if ANSWER_RE.match(line) or EXPLANATION_RE.match(line):
        return False
    match = SUBQUESTION_RE.match(line)
    if not match:
        return False
    text = match.group("text")
    hints = ("根据", "下列", "计算", "关于", "双方", "填写", "甲", "乙", "王", "张", "刘", "何", "魏", "该")
    return "（" in text or "(" in text or any(hint in text for hint in hints)


def parse_case_block(source: str, case_index: int, title: str, first_line: str, block_lines: list[str]) -> list[dict]:
    answer_start = len(block_lines)
    for idx, line in enumerate(block_lines):
        if re.match(r"^\s*1[.．、]\s*【答案】", line):
            answer_start = idx
            break

    prompt_lines = [first_line] + block_lines[:answer_start]
    for idx, line in enumerate(prompt_lines):
        if clean_line(line).startswith("【提示】"):
            prompt_lines = prompt_lines[:idx]
            break
    answer_lines = block_lines[answer_start:]
    answers = collect_case_answers(answer_lines)

    question_area_start = None
    for idx, line in enumerate(prompt_lines):
        if "要求" in line and ("小题" in line or "问题" in line):
            question_area_start = idx + 1
            break
    if question_area_start is None:
        for idx, line in enumerate(prompt_lines):
            if re.match(r"^\s*1[.．、]\s*", line) and looks_like_subquestion(line):
                question_area_start = idx
                break
    if question_area_start is None:
        question_area_start = 0

    sub_starts = []
    for idx, line in enumerate(prompt_lines[question_area_start:], start=question_area_start):
        if looks_like_subquestion(line):
            sub_starts.append(idx)

    if not sub_starts:
        return []

    material = join_lines(prompt_lines[: sub_starts[0]])
    questions = []
    for pos, start in enumerate(sub_starts):
        end = sub_starts[pos + 1] if pos + 1 < len(sub_starts) else len(prompt_lines)
        match = SUBQUESTION_RE.match(prompt_lines[start])
        if not match:
            continue
        sub_no = pos + 1
        first = match.group("text")
        sub_lines = [first] + prompt_lines[start + 1 : end]
        question_text, options = split_options(sub_lines)
        answer_data = answers.get(sub_no, {"answer": "", "explanation": ""})
        if not answer_data["answer"]:
            continue
        qtype = option_type_from_answer(answer_data["answer"], "多选题")
        questions.append(
            {
                "id": f"{source}-C{case_index}-{sub_no}",
                "source": source,
                "section": f"不定项选择题 {case_index:02d}",
                "caseTitle": title.strip(),
                "caseMaterial": material,
                "number": str(sub_no),
                "type": qtype,
                "declaredType": "不定项选择题",
                "stem": question_text,
                "options": options,
                "answer": "".join(sorted(set(answer_data["answer"]), key=answer_data["answer"].index)),
                "explanation": answer_data["explanation"],
            }
        )
    return questions


def parse_cases(source: str, lines: list[str]) -> list[dict]:
    questions = []
    case_positions = []
    for idx, line in enumerate(lines):
        match = CASE_RE.match(line)
        if match:
            case_positions.append((idx, match))

    for case_no, (start, match) in enumerate(case_positions, start=1):
        end = case_positions[case_no][0] if case_no < len(case_positions) else len(lines)
        _, title, rest = match.groups()
        questions.extend(parse_case_block(source, case_no, title, rest, lines[start + 1 : end]))
    return questions


def parse_text(source: str, text: str) -> list[dict]:
    lines = [line.rstrip() for line in text.splitlines()]
    first_case = next((idx for idx, line in enumerate(lines) if CASE_RE.match(line)), len(lines))
    standard = parse_standard(source, lines, 0, first_case, "单多判")
    cases = parse_cases(source, lines[first_case:])
    return standard + cases


def parse_source(source: str, path: Path) -> list[dict]:
    return parse_text(source, path.read_text(encoding="utf-8", errors="ignore"))
