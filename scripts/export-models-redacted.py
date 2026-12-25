#!/usr/bin/env python3
"""Owner-run, read-only: provider, model ID, class, prices, type, enabled.
No keys/prompts/account details. Usage: py export-models-redacted.py C:\\path\\nika.db"""
import sqlite3,sys,json
db=sqlite3.connect(f"file:{sys.argv[1]}?mode=ro",uri=True)
rows=db.execute("SELECT provider_id,upstream_id,capacity_class,price_in,price_out,enabled FROM models ORDER BY provider_id,upstream_id").fetchall()
print(json.dumps([{"provider":r[0],"model":r[1],"class":r[2],"price_in":r[3],"price_out":r[4],"enabled":bool(r[5])} for r in rows],indent=1))
