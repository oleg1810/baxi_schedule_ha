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

# Попередній стан розкладу в пам'яті Pyscript
last_state = None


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


@time_trigger("startup")
def initialize_baxi_schedule():
    global last_state

    try:
        last_state = read_current_schedule_state()
        log.info(
            f"Baxi schedule: початковий стан запам'ятовано: {last_state}"
        )
    except Exception as error:
        last_state = None
        log.error(f"Baxi schedule initialization error: {error}")


@service
def check_baxi_heating_schedule():
    global last_state

    try:
        desired_state = read_current_schedule_state()
    except Exception as error:
        log.error(f"Baxi schedule read error: {error}")
        return

    # Якщо стан ще не ініціалізований — тільки запам'ятовуємо
    if last_state is None:
        last_state = desired_state
        log.info(f"Baxi schedule baseline: {desired_state}")
        return

    # Немає зміни — нічого не робимо
    if desired_state == last_state:
        return

    # Фіксуємо зміну до виклику сервісів, щоб не повторювати команду
    last_state = desired_state

    if desired_state == 1:
        hvac_mode = "heat"
        message = "Розклад Baxi: HA надіслав команду УВІМКНУТИ опалення."
    else:
        hvac_mode = "off"
        message = "Розклад Baxi: HA надіслав команду ВИМКНУТИ опалення."

    service.call(
        "climate",
        "set_hvac_mode",
        entity_id="climate.openthermwt32_heating",
        hvac_mode=hvac_mode
    )

    service.call(
        "notify",
        "oleg_kinyayev",
        message=message
    )

    log.info(f"Baxi schedule: команда {hvac_mode} надіслана")
