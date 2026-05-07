# College Scorecard — Outcomes by School

Search and compare completion rates, debt, earnings, and loan repayment across 6,429 U.S. colleges and universities.

## What This Shows

Enter a school name, city, or zip code. For each institution, see:

- **Completion rate** — What fraction of students finish within 150% of normal time
- **Median debt** — How much the typical graduate owes
- **Median earnings** — What graduates earn 6 years after enrollment
- **Debt-to-earnings ratio** — Debt relative to what you'll earn
- **Loan repayment rate** — What fraction of borrowers are making progress on their loans after 3 years
- **Risk score** — Composite 0-100 score combining all outcome metrics (higher = worse)

For-profit institutions automatically show a comparison to the nearest public alternative.

## The Asymmetry

For-profit colleges spend heavily on marketing career outcomes while obscuring graduation rates, debt loads, and default rates. The students most likely to enroll at for-profit institutions — first-generation, low-income, disproportionately minority — are the least likely to have access to comparison data.

Key finding from this data:
- Public college graduates earn **$36,499** median at 6 years — **39% more** than for-profit graduates ($26,349)
- For-profit students are **nearly twice as likely** to receive Pell Grants (55% vs 31%), meaning the students with the fewest resources are paying for the worst outcomes
- For-profit 3-year loan repayment rate: **35.7%** vs **46.5%** at public institutions

## Data Source

U.S. Department of Education [College Scorecard](https://collegescorecard.ed.gov/data/) — Most Recent Cohorts, October 2025 release.

## Run Locally

```bash
# Download data
curl -L -o scorecard_raw.zip "https://ed-public-download.scorecard.network/downloads/Most-Recent-Cohorts-Institution_10032025.zip"
unzip -o scorecard_raw.zip -d raw_data

# Preprocess (requires Python 3.10+, pandas, numpy)
python3 preprocess.py

# Serve
python3 -m http.server 8000
# Open http://localhost:8000
```

## License

MIT
