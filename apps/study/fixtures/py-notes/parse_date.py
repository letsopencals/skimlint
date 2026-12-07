def parse_date(value, today=None):
    today = today or date.today()
    value = value.strip().lower()

    if value in ("today", "now"):
        return today
    if value == "yesterday":
        return today - timedelta(days=1)

    match = RELATIVE.fullmatch(value)
    if match:
        amount, unit = int(match["amount"]), match["unit"]
        return today - timedelta(days=amount * UNIT_DAYS[unit])

    return datetime.strptime(value, "%Y-%m-%d").date()
