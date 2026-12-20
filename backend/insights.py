import csv
import io
from datetime import date
from decimal import Decimal, InvalidOperation
import pandas as pd
import numpy as np
from scipy.stats import linregress


def parse_csv(text):
    reader = csv.DictReader(io.StringIO(text.strip()), strict=True)
    if reader.fieldnames != ["day","metric","amount"]:
        raise ValueError("Expected day,metric,amount")
    values = {}
    for row in reader:
        day = date.fromisoformat(row["day"])
        name = row["metric"]
        if None in row or name not in ("revenue","expenses","investment","leads","sales") or day > date.today():
            raise ValueError("Invalid metric, date or column")
        try:
            amount = Decimal(row["amount"])
        except InvalidOperation:
            raise ValueError("Invalid amount")
        if not amount.is_finite() or not 0 <= amount < 10**15 or amount.as_tuple().exponent < -2:
            raise ValueError("Invalid amount or precision")
        if name in ("leads","sales") and amount != int(amount):
            raise ValueError("Counts must be integers")
        if (day,name) in values:
            raise ValueError("Duplicate day and metric")
        values[day,name] = amount
    if not 1 <= len(values) <= 10000:
        raise ValueError("Supply 1 to 10000 rows")
    return values


def summarize(rows):
    if not rows:
        return {"daily":[], "totals":{}, "forecast":None, "roi":None, "profit":None}
    frame = pd.DataFrame(rows)
    totals = frame.groupby("metric")["amount"].sum().to_dict()
    totals.pop("active_users", None)
    daily = frame.pivot(index="day",columns="metric",values="amount").sort_index()
    forecast = profit = roi = None
    if "revenue" in daily:
        series = daily.revenue.dropna()
        if len(series) >= 7 and (series.index[-1]-series.index[0]).days == len(series)-1:
            x = np.arange(len(series))
            trend = linregress(x,series.to_numpy(dtype=float))
            forecast = round(max(0.0,trend.intercept+trend.slope*len(series)),2)
        if "expenses" in daily and daily.expenses.dropna().index.equals(series.index):
            profit = totals["revenue"]-totals["expenses"]
            if totals.get("investment"):
                roi = round(100*profit/totals["investment"],2)
    points = [{"day":str(day),**{k:float(v) for k,v in line.dropna().items()}}
              for day,line in daily.iterrows()]
    return {"daily":points,"totals":{k:float(v) for k,v in totals.items()},
            "profit":float(profit) if profit is not None else None,
            "roi":float(roi) if roi is not None else None,"forecast":forecast}
