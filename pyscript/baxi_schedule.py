from pathlib import Path
import csv
import io

SCHEDULE_FILE = "/config/baxi_heating_schedule.csv"
DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
TIME_SLOTS = [f"{hour:02d}:{minute:02d}" for hour in range(24) for minute in (0, 30)]


@pyscript_executor
def _read_schedule_file():
    path = Path(SCHEDULE_FILE)
    if not path.exists():
        return None
    return path.read_text(encoding="utf-8")


@pyscript_executor
def _write_schedule_file(csv_text):
    # Validate the complete file before replacing the existing schedule.
    rows = list(csv.reader(io.StringIO(csv_text)))
    expected_header = ["day"] + TIME_SLOTS

    if len(rows) != 8:
        raise ValueError("CSV повинен містити заголовок і рівно 7 днів.")
    if rows[0] != expected_header:
        raise ValueError("Неправильний заголовок або часові інтервали CSV.")

    for index, day in enumerate(DAY_NAMES, start=1):
        row = rows[index]
        if len(row) != 49 or row[0] != day:
            raise ValueError(f"Неправильний рядок для {day}.")
        if any(value not in ("0", "1") for value in row[1:]):
            raise ValueError(f"Для {day} дозволені лише значення 0 або 1.")

    path = Path(SCHEDULE_FILE)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = path.with_suffix(".csv.tmp")
    temp_path.write_text(csv_text, encoding="utf-8", newline="")
    temp_path.replace(path)
    return True


@service(supports_response="only")
def read_baxi_heating_schedule():
    """Повертає вміст /config/baxi_heating_schedule.csv редактору розкладу."""
    contents = _read_schedule_file()
    if contents is None:
        output = io.StringIO()
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(["day"] + TIME_SLOTS)
        for day in DAY_NAMES:
            writer.writerow([day] + ["0"] * 48)
        contents = output.getvalue()
        return {"csv": contents, "exists": False}

    return {"csv": contents, "exists": True}


@service
def save_baxi_heating_schedule(csv_data: str):
    """Перевіряє та зберігає тижневий розклад у /config/baxi_heating_schedule.csv."""
    _write_schedule_file(csv_data)
    log.info("Baxi weekly heating schedule saved to %s", SCHEDULE_FILE)
