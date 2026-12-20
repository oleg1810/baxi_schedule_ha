import csv
from datetime import datetime

SCHEDULE_FILE = "/config/baxi_heating_schedule.csv"

DAYS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]


@pyscript_executor
def _read_schedule_file():
    with open(SCHEDULE_FILE, "r", newline="", encoding="utf-8-sig") as file:
        return file.read()


def read_current_schedule_state():
    now = datetime.now().astimezone()
    day_name = DAYS[now.weekday()]
    slot_index = now.hour * 2 + now.minute // 30

    csv_text = _read_schedule_file()
    rows = list(csv.reader(csv_text.splitlines()))

    if not rows or len(rows[0]) != 49:
        raise ValueError("Неправильна структура CSV")

    day_row = next(
        (row for row in rows[1:] if row[0].strip() == day_name),
        None
    )

    if day_row is None or len(day_row) != 49:
        raise ValueError(f"Не знайдено правильний рядок для {day_name}")

    value = day_row[slot_index + 1].strip()

    if value not in ("0", "1"):
        raise ValueError(f"Неправильне значення розкладу: {value}")

    return int(value)


def _check_baxi_heating_schedule():
    try:
        desired_state = read_current_schedule_state()
    except Exception as error:
        log.error(f"Baxi schedule read error: {error}")
        return

    desired_hvac_mode = "heat" if desired_state == 1 else "off"
    actual_hvac_mode = state.get("climate.openthermwt32_heating")

    # Не надсилаємо команду, поки OTGateway не повідомив реальний стан
    if actual_hvac_mode not in ("heat", "off"):
        log.warning(
            f"Baxi schedule: стан OTGateway недоступний: {actual_hvac_mode}"
        )
        return

    # Розклад і фактичний режим збігаються — нічого не робимо
    if actual_hvac_mode == desired_hvac_mode:
        return

    # Режими не збігаються — надсилаємо команду
    service.call(
        "climate",
        "set_hvac_mode",
        entity_id="climate.openthermwt32_heating",
        hvac_mode=desired_hvac_mode
    )

    log.info(f"Baxi schedule: команда {desired_hvac_mode} надіслана")

    event.fire(
        "baxi_schedule_changed",
        hvac_mode=desired_hvac_mode
    )


@time_trigger("startup")
def initialize_baxi_schedule():
    _check_baxi_heating_schedule()


@service
def check_baxi_heating_schedule():
    _check_baxi_heating_schedule()
