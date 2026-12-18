# Hospital ER & Bed Queue Physics

Interactive Erlang-C (`M/M/c`) and Kingman (`G/G/c`) bed-occupancy simulator grounded in **Statistics Canada ODHF v1 (1,853 hospitals, 4,446 nursing/residential care facilities)** and **StatCan Table 13-10-0961 (2024 specialist wait shares)**.

**Live app:** https://sanh2o.github.io/hospital-er-bed-queue-physics/

## Highlights
- Shows the nonlinear hockey-stick boarding cliff between 85% and 95% effective occupancy.
- Models Alternate Level of Care (ALC) bed-blocking, nurse staffing ratios, seasonal RSV/flu surges, and length-of-stay shifts.
- Demonstrates why freeing 5% ALC beds often saves more ER boarding hours than building 5% new acute beds.

## Run Locally
```bash
node --test tests/model.test.mjs
node scripts/results.mjs
python3 scripts/qa_domain.py
```

## License
MIT (see `LICENSE`).
