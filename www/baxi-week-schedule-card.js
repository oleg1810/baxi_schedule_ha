
class BaxiWeekScheduleCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });

    this._days = [
      "Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"
    ];

    this._csvDays = [
      "Monday", "Tuesday", "Wednesday",
      "Thursday", "Friday", "Saturday", "Sunday"
    ];

    this._slots = Array.from({ length: 48 }, (_, i) => {
      const h = String(Math.floor(i / 2)).padStart(2, "0");
      return `${h}:${i % 2 ? "30" : "00"}`;
    });

    this._grid = Array.from(
      { length: 7 },
      () => Array(48).fill(0)
    );

    this._savedCsv = "";
    this._loading = false;
    this._dirty = false;
    this._hasLoaded = false;
    this._status = "Очікування Home Assistant…";
  }

  setConfig(config) {
    this._config = config || {};
    this._render();
    if (this._hass) this._load();
  }

  set hass(hass) {
    this._hass = hass;

    if (
      this._config &&
      !this._hasLoaded &&
      !this._loading
    ) {
      this._load();
    }
  }

  getCardSize() {
    return 12;
  }

  async _load() {
    if (!this._hass || this._loading || this._hasLoaded) return;

    this._loading = true;
    this._status = "Завантажую розклад…";
    this._render();

    try {
      const result = await this._hass.callWS({
        type: "call_service",
        domain: "pyscript",
        service: "read_baxi_heating_schedule",
        service_data: {},
        return_response: true
      });

      const csvText = result?.response?.csv;

      if (typeof csvText !== "string") {
        throw new Error("Сервіс не повернув CSV.");
      }

      this._grid = this._parseCsv(csvText);
      this._savedCsv = this._toCsv(this._grid);
      this._dirty = false;

      this._status = result.response.exists
        ? "Розклад завантажено."
        : "Файл ще не створено. Усі інтервали вимкнені.";

      this._hasLoaded = true;

    } catch (err) {
      this._status = `Помилка завантаження: ${err.message}`;
    } finally {
      this._loading = false;
      this._render();
    }
  }

  _parseCsv(csvText) {
    const lines = csvText.trim().split(/\r?\n/);

    if (lines.length !== 8) {
      throw new Error("CSV повинен містити 7 днів.");
    }

    const expectedSlots = ["day", ...this._slots];

    const header = lines[0].split(",");

    if (
      header.length !== 49 ||
      header.some((v, i) => v !== expectedSlots[i])
    ) {
      throw new Error("Неправильний заголовок CSV.");
    }

    const result = [];

    for (let day = 0; day < 7; day++) {
      const fields = lines[day + 1].split(",");

      if (
        fields.length !== 49 ||
        fields[0] !== this._csvDays[day]
      ) {
        throw new Error(
          `Неправильний рядок: ${this._csvDays[day]}`
        );
      }

      const values = fields.slice(1).map(value => {
        if (value !== "0" && value !== "1") {
          throw new Error("Дозволені лише значення 0 та 1.");
        }
        return Number(value);
      });

      result.push(values);
    }

    return result;
  }

  _toCsv(grid) {
    const header = ["day", ...this._slots].join(",");

    const rows = this._csvDays.map((day, i) =>
      [day, ...grid[i].map(v => String(v))].join(",")
    );

    return [header, ...rows].join("\n") + "\n";
  }

  _toggle(day, slot) {
    this._grid[day][slot] =
      this._grid[day][slot] ? 0 : 1;

    this._dirty =
      this._toCsv(this._grid) !== this._savedCsv;

    this._render();
  }

  async _save() {
    if (!this._hass || this._loading || !this._dirty) return;

    this._loading = true;
    this._status = "Зберігаю CSV…";
    this._render();

    try {
      const csv_data = this._toCsv(this._grid);

      await this._hass.callService(
        "pyscript",
        "save_baxi_heating_schedule",
        { csv_data }
      );

      this._savedCsv = csv_data;
      this._dirty = false;
      this._status =
        "Збережено: /config/baxi_heating_schedule.csv";

    } catch (err) {
      this._status = `Помилка збереження: ${err.message}`;
    } finally {
      this._loading = false;
      this._render();
    }
  }

  _render() {
    const dayHeaders = this._days.map(day =>
      `<th class="dayhead">${day}</th>`
    ).join("");

    const timeRows = this._slots.map((slot, s) => {
      const cells = this._days.map((day, d) => {
        const value = this._grid[d][s];

        return `
          <td>
            <button
              class="cell ${value ? "on" : "off"}"
              data-day="${d}"
              data-slot="${s}"
              title="${day}, ${slot}: ${value ? "Увімкнено" : "Вимкнено"}"
              aria-label="${day}, ${slot}"
            ></button>
          </td>
        `;
      }).join("");

      return `
        <tr class="${s % 2 === 0 ? "hour-start" : ""}">
          <th class="time">${slot}</th>
          ${cells}
        </tr>
      `;
    }).join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
        }

        ha-card {
          padding: 12px;
          overflow: hidden;
        }

        .heading {
          font-size: 18px;
          font-weight: 600;
          margin-bottom: 6px;
        }

        .hint {
          color: var(--secondary-text-color);
          font-size: 13px;
          margin-bottom: 12px;
        }

        .legend {
          display: flex;
          gap: 16px;
          flex-wrap: wrap;
          font-size: 13px;
          margin: 8px 0 12px;
        }

        .swatch {
          display: inline-block;
          width: 14px;
          height: 14px;
          border-radius: 3px;
          vertical-align: -2px;
          margin-right: 5px;
          border: 1px solid var(--divider-color);
        }

        .swatch.on {
          background: var(--success-color, #2e9d55);
        }

        .swatch.off {
          background: var(--disabled-color, #999);
          opacity: .35;
        }

        .scroller {
          width: 100%;
          overflow-x: hidden;
          border: 1px solid var(--divider-color);
          border-radius: 8px;
        }

        table {
          border-collapse: separate;
          border-spacing: 0;
          table-layout: fixed;
          width: 100%;
        }

        th, td {
          padding: 0;
          text-align: center;
          border-right: 1px solid var(--divider-color);
          border-bottom: 1px solid var(--divider-color);
        }

        thead th {
          height: 34px;
          font-size: 12px;
          color: var(--secondary-text-color);
          font-weight: 600;
          background: var(--secondary-background-color);
        }

        .timehead {
          width: 54px;
        }

        .time {
          width: 54px;
          padding: 0 4px;
          text-align: right;
          white-space: nowrap;
          background: var(--card-background-color);
          color: var(--secondary-text-color);
          font-size: 10px;
          font-weight: 500;
        }

        .dayhead {
          padding: 0 1px;
          white-space: nowrap;
          font-size: 12px;
        }

        td {
          height: 22px;
        }

        .cell {
          display: block;
          width: 100%;
          height: 22px;
          border: 0;
          border-radius: 2px;
          cursor: pointer;
          padding: 0;
          background: var(--disabled-color, #999);
          opacity: .22;
          touch-action: manipulation;
        }

        .cell.on {
          background: var(--success-color, #2e9d55);
          opacity: 1;
        }

        .hour-start th,
        .hour-start td {
          border-top: 1px solid var(--divider-color);
        }

        .cell:focus-visible {
          outline: 2px solid var(--primary-color);
          outline-offset: -2px;
        }

        .actions {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-top: 14px;
          flex-wrap: wrap;
        }

        .save {
          border: 0;
          border-radius: 8px;
          padding: 10px 20px;
          color: var(--text-primary-color);
          background: var(--primary-color);
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
        }

        .save:disabled {
          opacity: .45;
          cursor: default;
        }

        .status {
          color: var(--secondary-text-color);
          font-size: 12px;
          min-height: 18px;
          overflow-wrap: anywhere;
        }

        @media (max-width: 600px) {
          ha-card {
            padding: 8px;
          }

          .heading {
            font-size: 16px;
          }

          .time,
          .timehead {
            width: 43px;
            font-size: 9px;
          }

          .dayhead {
            font-size: 10px;
          }

          td {
            height: 20px;
          }

          .cell {
            height: 20px;
          }
        }
      </style>

      <ha-card>
        <div class="heading">Розклад опалення Baxi</div>

        <div class="hint">
          Час вертикально, дні тижня горизонтально.
          Один інтервал — 30 хвилин.
        </div>

        <div class="legend">
          <span><i class="swatch on"></i>Опалення увімкнене</span>
          <span><i class="swatch off"></i>Опалення вимкнене</span>
        </div>

        <div class="scroller">
          <table>
            <thead>
              <tr>
                <th class="timehead">Час</th>
                ${dayHeaders}
              </tr>
            </thead>
            <tbody>${timeRows}</tbody>
          </table>
        </div>

        <div class="actions">
          <button
            class="save"
            ${this._loading || !this._dirty ? "disabled" : ""}
          >
            Зберегти
          </button>

          <span class="status"></span>
        </div>
      </ha-card>
    `;

    const status = this.shadowRoot.querySelector(".status");
    if (status) status.textContent = this._status;

    this.shadowRoot.querySelector("tbody")
      ?.addEventListener("click", event => {
        const button = event.target.closest(
          "button[data-day][data-slot]"
        );

        if (!button) return;

        this._toggle(
          Number(button.dataset.day),
          Number(button.dataset.slot)
        );
      });

    this.shadowRoot.querySelector(".save")
      ?.addEventListener("click", () => this._save());
  }
}

if (!customElements.get("baxi-week-schedule-card")) {
  customElements.define(
    "baxi-week-schedule-card",
    BaxiWeekScheduleCard
  );
}

window.customCards = window.customCards || [];

window.customCards.push({
  type: "baxi-week-schedule-card",
  name: "Baxi Week Schedule",
  description: "Тижневий редактор розкладу Baxi: 48 рядків × 7 днів."
});
