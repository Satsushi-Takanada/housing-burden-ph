# Copy Proposals — Lede and Six Findings

> **Status:** Draft proposals for author review. **Live website prose has not been modified.**
> Edit any wording below in your own voice before applying it to `src/components/HeroGapLedger.tsx` and `src/components/DescriptiveFindings.tsx`.
>
> **Style rules applied:**
> - Every number matches `All Data for Housing Burden.xlsx` / `src/data/housingData.json` exactly.
> - Plain thesis voice and short sentences.
> - No em dashes (`—`), no lists of three, and no vague filler phrases.
> - Each finding states the claim, the key numbers, and one explicit caveat.

---

## Lede (`src/components/HeroGapLedger.tsx`)

### Before
> **NCR has the highest housing burden in 2023 at 174.43, or 2.10 times BARMM's level.** From 2009 to 2023, the average housing burden across all 17 regions rose from 98.45 to a peak of 114.23 in 2021 before settling at 108.60 in 2022–2023, with sharp regional differences—from Caraga (+57.1%) to CAR (−24.1%).

### After (Proposed)
> **NCR recorded the highest housing burden in 2023 at 174.43, which is 2.10 times BARMM's level of 82.88.** Across all 17 regions, the simple average rose from 98.45 in 2009 to a peak of 114.23 in 2021. It stood at 108.60 in both 2022 and 2023. Regional changes over the period ranged from +57.1% in Caraga to −24.1% in CAR.

---

## Finding 1 (`src/components/DescriptiveFindings.tsx`)

### Before
- **Headline:** Metro Manila remained highest every year, while the gap narrowed
- **Body:** NCR ranked #1 in housing burden in every single year—starting at 177.44 in 2009, reaching a high of 184.56 in 2021, and standing at 174.43 in 2022–2023. Even so, the gap between the highest and lowest regions narrowed from 2.62× in 2009 (NCR vs. SOCCSKSARGEN at 67.69) to 2.10× in 2023 (NCR vs. BARMM at 82.88). Because NCR is much higher than other regions, including it raises the 2023 regional average by +4.11 points (104.49 to 108.60).

### After (Proposed)
- **Headline:** NCR led every year, though the gap with the lowest region narrowed
- **Body:** NCR ranked first in every year from 2009 to 2023. Its index stood at 177.44 in 2009 and reached 184.56 in 2021 before falling to 174.43 in 2022 and 2023. Over the full period, the highest-to-lowest ratio narrowed from 2.62 times in 2009 (NCR vs. SOCCSKSARGEN at 67.69) to 2.10 times in 2023 (NCR vs. BARMM at 82.88). One caveat is that NCR alone lifts the 2023 regional average by +4.11 points, from 104.49 to 108.60, so unweighted national averages reflect Metro Manila's scale.

---

## Finding 2 (`src/components/DescriptiveFindings.tsx`)

### Before
- **Headline:** Regions moved in very different directions from 2009 to 2023
- **Body:** Across all 17 regions, average housing burden increased by +10.3% (98.45 to 108.60), but regional paths differed sharply. Caraga experienced the largest increase (68.84 to 108.14, +57.1%, peaking at 128.83 in 2021), followed by Eastern Visayas (76.79 to 107.41, +39.9%). In contrast, CAR posted the largest decrease (147.54 to 112.04, −24.1%), dropping from 2nd highest in 2009 to 5th in 2023.

### After (Proposed)
- **Headline:** Regional changes diverged widely between 2009 and 2023
- **Body:** The 17-region simple average rose by +10.3% from 2009 to 2023 (98.45 to 108.60), while individual regions moved in opposite directions. Caraga posted the largest increase at +57.1% (68.84 to 108.14, peaking at 128.83 in 2021), followed by Eastern Visayas at +39.9% (76.79 to 107.41). CAR recorded the largest drop at −24.1% (147.54 to 112.04), moving from 2nd highest in 2009 to 5th in 2023. One caveat is that 2023 figures equal 2022 values in all 17 regions, so endpoint changes stop reflecting new survey data after 2022.

---

## Finding 3 (`src/components/DescriptiveFindings.tsx`)

### Before
- **Headline:** Housing burden jumped nationwide between 2018 and 2021, then eased in 2022
- **Body:** After staying relatively steady between 94 and 99 from 2009 to 2018 (dipping to 94.07 in 2018), the 17-region average climbed by +20.16 points (+21.4%) to its peak of 114.23 in 2021, with 17 out of 17 regions increasing. In 2022, the average eased by −5.63 points to 108.60.

### After (Proposed)
- **Headline:** All 17 regions rose between 2018 and 2021, then eased in 2022
- **Body:** Housing burden rose nationwide between 2018 and 2021. The 17-region average stayed between 94 and 99 from 2009 to 2018, reaching 94.07 in 2018. It then climbed by +20.16 points (+21.4%) to 114.23 in 2021 as all 17 regions increased, before easing by −5.63 points to 108.60 in 2022. One caveat is that 2019 and 2020 are inter-survey estimates between the 2018 and 2021 FIES rounds, so the exact year-by-year timing inside that three-year jump cannot be observed directly.

---

## Finding 4 (`src/components/DescriptiveFindings.tsx`)

### Before
- **Headline:** Regions with larger economies tend to have higher housing burden
- **Body:** From 2013 to 2023, housing burden shows a strong positive correlation with both Real GRDP (r = +0.84) and GRDP per capita (r = +0.82). Removing NCR lowers both numbers—to r = +0.62 for Real GRDP and r = +0.61 for GRDP per capita—showing that Metro Manila has a major effect, though a clear positive link still remains across the rest of the country.

### After (Proposed)
- **Headline:** Larger regional economies correlate with higher housing burden
- **Body:** Regional output is strongly correlated with housing burden across 2013 to 2023. Pooled Pearson r is +0.84 for Real GRDP and +0.82 for GRDP per capita. Excluding NCR lowers r to +0.62 for Real GRDP and +0.61 for GRDP per capita, showing a substantial Metro Manila effect alongside a positive pattern in the remaining 16 regions. One caveat is that Pearson r measures linear association rather than causation, and pooled 2013 to 2023 counts include inter-survey estimates (with Region I omitted from GRDP per capita).

---

## Finding 5 (`src/components/DescriptiveFindings.tsx`)

### Before
- **Headline:** Same-year regional inflation shows almost no direct link to housing burden
- **Body:** Across 2013–2023, the overall correlation between annual regional inflation and housing burden is close to zero: r = −0.01 across all 17 regions and r = +0.09 without NCR. This weak same-year link holds across both low-inflation years (2015) and high-inflation years (2018 and 2022–2023).

### After (Proposed)
- **Headline:** Same-year regional inflation shows almost no linear link to housing burden
- **Body:** Annual regional inflation shows nearly zero linear association with housing burden from 2013 to 2023. Pooled Pearson r is −0.01 across all 17 regions and +0.09 without NCR. This near-zero link holds in both low-inflation periods (2015) and high-inflation periods (2018 and 2022 to 2023). One caveat is that this comparison checks same-year rates only and does not test lagged inflation or cumulative price levels.

---

## Finding 6 (`src/components/DescriptiveFindings.tsx`)

### Before
- **Headline:** More populated regions generally report higher housing burden
- **Body:** Total regional population has a moderate-to-strong positive correlation with housing burden from 2013 to 2023: r = +0.65 across all 17 regions, and r = +0.50 when excluding NCR.

### After (Proposed)
- **Headline:** More populated regions tend to have higher housing burden
- **Body:** Regional population shows a positive linear correlation with housing burden from 2013 to 2023. Pooled Pearson r is +0.65 across all 17 regions and +0.50 without NCR. One caveat is that non-census years are linearly interpolated and population follows post-NIR 2024 boundaries, which reduces Western Visayas and Central Visayas relative to their pre-NIR housing burden series.
