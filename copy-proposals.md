# Copy Proposals — Lede and Five Findings (2013–2023 Balanced Panel)

> **Status:** Draft proposals updated for the standardized **2013–2023** four-variable panel (Housing Burden, GRDP per capita, Real GRDP, Total Population; Regional Inflation omitted; all 17 regions included).
>
> **Style rules applied:**
> - Every number matches `All Data for Housing Burden.xlsx` / `src/data/housingData.json` exactly.
> - Plain thesis voice and short sentences.
> - No em dashes, no lists of three, and no vague filler phrases.
> - Each finding states the claim, the key numbers, and one explicit caveat.

---

## Lede (`src/components/HeroGapLedger.tsx`)

### Proposed Copy
> **NCR recorded the highest housing burden in 2023 at 174.43, which is 2.10 times BARMM's level of 82.88.** Across all 17 regions, the simple average rose from 99.06 in 2013 to a peak of 114.23 in 2021. It stood at 108.60 in both 2022 and 2023. Eleven-year regional changes ranged from +36.9% in Cagayan Valley to −11.8% in CAR.

---

## Finding 1 (`src/components/DescriptiveFindings.tsx`)

### Proposed Copy
- **Headline:** NCR led every year from 2013 to 2023 while the regional ratio narrowed
- **Body:** NCR ranked first in every year from 2013 to 2023. Its index stood at 176.08 in 2013 and reached 184.56 in 2021 before falling to 174.43 in 2022 and 2023. Over the 11-year window, the highest-to-lowest ratio narrowed from 2.40 times in 2013 (NCR vs. Cagayan Valley at 73.46) to 2.10 times in 2023 (NCR vs. BARMM at 82.88). One caveat is that 2023 figures equal 2022 values across all 17 regions, so endpoint gaps stop reflecting new survey data after 2022.

---

## Finding 2 (`src/components/DescriptiveFindings.tsx`)

### Proposed Copy
- **Headline:** Regional changes diverged widely between 2013 and 2023
- **Body:** The 17-region simple average rose by +9.6% from 2013 to 2023 (99.06 to 108.60), while individual regions moved in opposite directions. Cagayan Valley posted the largest increase at +36.9% (73.46 to 100.55), followed by Caraga at +30.7% (82.74 to 108.14, peaking at 128.83 in 2021). CAR recorded the largest drop at −11.8% (127.10 to 112.04). One caveat is that 2013 and 2023 are non-survey estimated years, whereas FIES survey rounds inside the study window occurred in 2015, 2018, and 2021.

---

## Finding 3 (`src/components/DescriptiveFindings.tsx`)

### Proposed Copy
- **Headline:** All 17 regions rose between 2018 and 2021, then eased in 2022
- **Body:** Housing burden rose nationwide between 2018 and 2021. From a 2018 trough of 94.07, the 17-region average climbed by +20.16 points (+21.4%) to 114.23 in 2021 as all 17 regions increased. It then eased by −5.63 points to 108.60 in 2022. One caveat is that 2019 and 2020 are inter-survey estimates between the 2018 and 2021 FIES rounds, so the exact year-by-year timing inside that jump cannot be observed directly.

---

## Finding 4 (`src/components/DescriptiveFindings.tsx`)

### Proposed Copy
- **Headline:** Larger regional economies strongly correlate with higher housing burden
- **Body:** Regional economic output is strongly correlated with housing burden across 2013 to 2023. Pooled Pearson r is +0.84 for Real GRDP (n = 187) and +0.82 for GRDP per capita (n = 176). One caveat is that Pearson r measures linear association rather than causation, and Region I is omitted from GRDP per capita due to placeholder +1/year entries in the source workbook.

---

## Finding 5 (`src/components/DescriptiveFindings.tsx`)

### Proposed Copy
- **Headline:** More populated regions tend to have higher housing burden
- **Body:** Regional population shows a positive linear correlation with housing burden from 2013 to 2023. Pooled Pearson r is +0.65 across all 17 regions (n = 187). One caveat is that non-census years are linearly interpolated and population follows post-NIR 2024 boundaries, which reduces Western Visayas and Central Visayas relative to their pre-NIR housing burden series.
