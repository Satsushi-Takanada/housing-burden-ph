/**
 * CENTRALIZED THESIS CONFIGURATION
 * ---------------------------------------------------------------------------
 * Edit this single file to update all author-supplied thesis prose, metadata,
 * variable definitions, econometric model results, citation settings, and
 * references without touching any React component.
 *
 * Any string containing "[I WILL FILL IN]" is automatically detected by the UI
 * and displayed with a clear scholarly "Author text pending" badge so draft
 * fields are never mistaken for finalized claims.
 */

import type { MetricKey } from '../types/data';

export const PLACEHOLDER_TOKEN = '[I WILL FILL IN]';

export function isPlaceholderText(value: string): boolean {
  return value.includes(PLACEHOLDER_TOKEN);
}

export interface HypothesisEntry {
  id: string;
  code: string;
  variable: Exclude<MetricKey, 'housingBurden'> | 'general';
  expectedRelationship: string;
  statement: string;
}

export interface VariableDoc {
  key: MetricKey;
  label: string;
  shortLabel: string;
  workbookSource: string;
  yearsLabel: string;
  /** Until confirmed by author, strictly labelled "as supplied" */
  unitDisplay: string;
  unitConfirmed: boolean;
  definition: string;
  constructionNote: string;
}

export interface RegressionCoefficientRow {
  variableLabel: string;
  variableNote?: string;
  /** Keys match column IDs in EconometricTableConfig.columns */
  values: Record<string, { estimate: string; stdError?: string }>;
}

export interface RegressionDiagnosticRow {
  label: string;
  values: Record<string, string>;
}

export interface EconometricTableConfig {
  tableNumber: string;
  title: string;
  subtitle: string;
  dependentVariable: string;
  panelStructure: string;
  sampleNote: string;
  estimationNotes: string;
  columns: Array<{
    id: string;
    label: string;
    sublabel: string;
  }>;
  coefficients: RegressionCoefficientRow[];
  diagnostics: RegressionDiagnosticRow[];
  significanceLegend: string;
}

export interface ReferenceEntry {
  id: string;
  category: 'Primary Data' | 'Methodology' | 'Literature';
  citationText: string;
  url?: string;
}

export interface ThesisConfig {
  meta: {
    siteShortTitle: string;
    thesisTitle: string;
    subtitle: string;
    author: string;
    coAuthors: string;
    institution: string;
    department: string;
    degreeProgram: string;
    adviser: string;
    defenseDate: string;
    version: string;
    siteUrl: string;
  };
  citation: {
    style: 'APA 7' | 'Chicago' | 'Harvard' | 'Other';
    styleNote: string;
  };
  researchQuestion: {
    primary: string;
    subQuestions: string[];
  };
  hypotheses: HypothesisEntry[];
  variables: Record<MetricKey, VariableDoc>;
  methodologyAuthorSections: {
    researchDesign: string;
    dataSourcesProvenance: string;
    econometricSpecification: string;
    sensitivityChecks: string;
  };
  limitationsAuthorNotes: string[];
  econometricTables: EconometricTableConfig[];
  references: ReferenceEntry[];
}

export const thesisConfig: ThesisConfig = {
  meta: {
    siteShortTitle: 'PH Housing Burden',
    thesisTitle: 'Regional Housing Burden in the Philippines, 2009–2023',
    subtitle:
      'Interactive overview of housing burden across all 17 Philippine regions (2009–2023) and how it relates to regional output, inflation, and population (2013–2023).',
    author: '[I WILL FILL IN — Author Full Name]',
    coAuthors: '',
    institution: '[I WILL FILL IN — University / Institution]',
    department: '[I WILL FILL IN — College / Department]',
    degreeProgram: 'Bachelor of Science in Accounting',
    adviser: '[I WILL FILL IN — Thesis Adviser]',
    defenseDate: '[I WILL FILL IN — Month Year]',
    version: '1.0.0',
    siteUrl: '[I WILL FILL IN — Deployed Vercel URL]',
  },

  citation: {
    style: 'APA 7',
    styleNote:
      '[I WILL FILL IN — Confirm APA 7 or specify preferred house style in thesisConfig.ts]',
  },

  researchQuestion: {
    primary: '[I WILL FILL IN — Primary thesis research question]',
    subQuestions: [
      '[I WILL FILL IN — Sub-question 1: e.g., spatial and temporal variation across the 17 Philippine regions, 2009–2023]',
      '[I WILL FILL IN — Sub-question 2: e.g., relationship with regional economic output, inflation, and demographic scale, 2013–2023]',
    ],
  },

  hypotheses: [
    {
      id: 'h1',
      code: 'H1',
      variable: 'grdpPerCapita',
      expectedRelationship: '[I WILL FILL IN — Expected sign / direction]',
      statement:
        '[I WILL FILL IN — Hypothesis linking GRDP per capita to regional housing burden]',
    },
    {
      id: 'h2',
      code: 'H2',
      variable: 'realGrdp',
      expectedRelationship: '[I WILL FILL IN — Expected sign / direction]',
      statement:
        '[I WILL FILL IN — Hypothesis linking Real GRDP to regional housing burden]',
    },
    {
      id: 'h3',
      code: 'H3',
      variable: 'inflation',
      expectedRelationship: '[I WILL FILL IN — Expected sign / direction]',
      statement:
        '[I WILL FILL IN — Hypothesis linking regional inflation to regional housing burden]',
    },
    {
      id: 'h4',
      code: 'H4',
      variable: 'population',
      expectedRelationship: '[I WILL FILL IN — Expected sign / direction]',
      statement:
        '[I WILL FILL IN — Hypothesis linking regional population scale to regional housing burden]',
    },
  ],

  variables: {
    housingBurden: {
      key: 'housingBurden',
      label: 'Housing Burden',
      shortLabel: 'Housing Burden',
      workbookSource: 'With GRDP per capita, Table 1 (rows 2–17)',
      yearsLabel: '2009–2023 (15 years)',
      unitDisplay: 'Index',
      unitConfirmed: false,
      definition:
        '[I WILL FILL IN — Exact operational definition, formula, numerator/denominator, and base period of the Housing Burden index]',
      constructionNote:
        'Workbook values span 2009–2023 across 17 FIES regions. Intermediate years within 3-year FIES intervals (2009–2012, 2012–2015, 2015–2018, 2018–2021) move smoothly, and 2023 values are identical to 2022 across all 17 regions.',
    },
    grdpPerCapita: {
      key: 'grdpPerCapita',
      label: 'GRDP per Capita',
      shortLabel: 'GRDP per capita',
      workbookSource: 'With GRDP per capita, Table 2 (rows 19–30)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: 'Per person',
      unitConfirmed: false,
      definition:
        '[I WILL FILL IN — Confirm price basis (current vs. constant prices), base year, and currency unit for GRDP per capita]',
      constructionNote:
        'Region I (Ilocos Region) is excluded from all GRDP per capita charts and summary statistics because its workbook cells increment strictly by +1 per year (59,312 to 59,322), indicating placeholder entries.',
    },
    realGrdp: {
      key: 'realGrdp',
      label: 'Real GRDP',
      shortLabel: 'Real GRDP',
      workbookSource: 'With Real GRDP, Table 2 (rows 19–30)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: 'Regional total',
      unitConfirmed: false,
      definition:
        '[I WILL FILL IN — Confirm exact unit and constant-price base year (2018 ratios vs. GRDP per capita suggest thousands of constant 2018 pesos)]',
      constructionNote:
        'Includes all 17 regions (Ilocos Region does not exhibit the +1/year placeholder pattern in Real GRDP).',
    },
    inflation: {
      key: 'inflation',
      label: 'Regional Inflation Rate',
      shortLabel: 'Inflation Rate',
      workbookSource: 'inflation rate sheet (rows 1–12; matches With GRDP per capita rows 32–43)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: 'Annual %',
      unitConfirmed: false,
      definition:
        '[I WILL FILL IN — Confirm CPI basket base year and whether values are annual headline CPI inflation rates (%) per region]',
      constructionNote:
        'Contains one negative observation: NCR in 2015 (-0.1). Linear scales and log-transform options handle non-positive values explicitly without silent omission.',
    },
    population: {
      key: 'population',
      label: 'Total Population',
      shortLabel: 'Population',
      workbookSource: 'With GRDP per capita, Projected Mid-Year Population table (rows 46–57)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: 'Persons',
      unitConfirmed: true,
      definition:
        '[I WILL FILL IN — Confirm census benchmark dates (2010, 2015, 2020, 2024) and interpolation convention]',
      constructionNote:
        'Piecewise linearly interpolated between census benchmark years. Reflects post-NIR 2024 Census boundaries, leaving Western Visayas (Region VI) and Central Visayas (Region VII) with smaller footprints than their pre-NIR Housing Burden and GRDP series.',
    },
  },

  methodologyAuthorSections: {
    researchDesign:
      '[I WILL FILL IN — Describe overall thesis research design, panel scope (17 regions x 11 years, 2013–2023), and why regional panel analysis is appropriate]',
    dataSourcesProvenance:
      '[I WILL FILL IN — Document primary statistical agency sources (e.g., PSA FIES, Regional Accounts, CPI, Census of Population) and extraction dates]',
    econometricSpecification:
      '[I WILL FILL IN — Specify formal panel regression equation(s), functional form (level vs. log-log), fixed/random effects choice, and standard-error clustering]',
    sensitivityChecks:
      '[I WILL FILL IN — Document robustness checks: e.g., excluding NCR, excluding Ilocos in GRDP per capita models, using Real GRDP vs. GRDP per capita, restricting to FIES benchmark years, and checking NIR boundary sensitivity]',
  },

  limitationsAuthorNotes: [
    '[I WILL FILL IN — Additional thesis-specific conceptual, econometric, or data limitations beyond the workbook audit notes]',
  ],

  econometricTables: [
    {
      tableNumber: 'Table 1',
      title: 'Panel Regression Estimates of Regional Housing Burden (2013–2023)',
      subtitle:
        'Publication-ready template for balanced regional panel specifications (N = 17 regions x 11 years = 187 region-years; or 176 excluding Ilocos in GRDPpc models). Populate estimates in src/content/thesisConfig.ts.',
      dependentVariable: 'Housing Burden Index (or ln Housing Burden) [I WILL FILL IN]',
      panelStructure: 'Balanced regional panel, i = 1..17 (FIES IDs), t = 2013..2023',
      sampleNote:
        'Note: Flagged observations (2023 carry-forward, Ilocos GRDPpc placeholder, NIR population boundary shift in Regions VI & VII, and FIES/Census interpolation) should be addressed in robustness columns.',
      estimationNotes:
        '[I WILL FILL IN — State estimator details, clustered/Driscoll-Kraay/Newey-West standard errors in parentheses, and exact sample exclusions per column.]',
      columns: [
        { id: 'm1', label: '(1) Pooled OLS', sublabel: 'Baseline' },
        { id: 'm2', label: '(2) Fixed Effects', sublabel: 'Region FE' },
        { id: 'm3', label: '(3) Two-Way FE', sublabel: 'Region + Year FE' },
        { id: 'm4', label: '(4) Random Effects', sublabel: 'GLS' },
        { id: 'm5', label: '(5) Robustness', sublabel: 'Excl. NCR / Alt.' },
      ],
      coefficients: [
        {
          variableLabel: 'GRDP per capita (or ln GRDPpc)',
          variableNote: 'Excl. Region I (Ilocos) placeholder if used',
          values: {
            m1: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m2: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m3: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m4: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m5: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
          },
        },
        {
          variableLabel: 'Real GRDP (or ln Real GRDP)',
          variableNote: 'All 17 regions available',
          values: {
            m1: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m2: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m3: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m4: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m5: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
          },
        },
        {
          variableLabel: 'Regional Inflation',
          variableNote: 'Includes NCR 2015 = -0.1 (keep in levels)',
          values: {
            m1: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m2: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m3: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m4: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m5: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
          },
        },
        {
          variableLabel: 'Total Population (or ln Population)',
          variableNote: 'Post-NIR boundary caveat for Regions VI & VII',
          values: {
            m1: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m2: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m3: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m4: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m5: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
          },
        },
        {
          variableLabel: 'Constant',
          values: {
            m1: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m2: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m3: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m4: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m5: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
          },
        },
      ],
      diagnostics: [
        {
          label: 'Region Fixed Effects',
          values: { m1: 'No', m2: 'Yes', m3: 'Yes', m4: 'No', m5: '[I WILL FILL IN]' },
        },
        {
          label: 'Year Fixed Effects',
          values: { m1: 'No', m2: 'No', m3: 'Yes', m4: 'No', m5: '[I WILL FILL IN]' },
        },
        {
          label: 'Observations (N)',
          values: {
            m1: '[I WILL FILL IN]',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '[I WILL FILL IN]',
            m5: '[I WILL FILL IN]',
          },
        },
        {
          label: 'Regions (i)',
          values: {
            m1: '17 (or 16)',
            m2: '17 (or 16)',
            m3: '17 (or 16)',
            m4: '17 (or 16)',
            m5: '16 (or 15)',
          },
        },
        {
          label: 'R-squared (Within / Overall)',
          values: {
            m1: '[I WILL FILL IN]',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '[I WILL FILL IN]',
            m5: '[I WILL FILL IN]',
          },
        },
        {
          label: 'F-statistic / Wald chi-sq (p-value)',
          values: {
            m1: '[I WILL FILL IN]',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '[I WILL FILL IN]',
            m5: '[I WILL FILL IN]',
          },
        },
        {
          label: 'Hausman test (FE vs. RE, p-value)',
          values: {
            m1: '—',
            m2: '[I WILL FILL IN]',
            m3: '—',
            m4: '[I WILL FILL IN]',
            m5: '—',
          },
        },
        {
          label: 'Breusch-Pagan / Modified Wald (Heteroskedasticity)',
          values: {
            m1: '[I WILL FILL IN]',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '[I WILL FILL IN]',
            m5: '[I WILL FILL IN]',
          },
        },
        {
          label: 'Wooldridge test (AR(1) Serial Correlation)',
          values: {
            m1: '—',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '—',
            m5: '[I WILL FILL IN]',
          },
        },
        {
          label: 'Pesaran CD (Cross-Sectional Dependence)',
          values: {
            m1: '—',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '[I WILL FILL IN]',
            m5: '[I WILL FILL IN]',
          },
        },
        {
          label: 'Mean / Max VIF',
          values: {
            m1: '[I WILL FILL IN]',
            m2: '—',
            m3: '—',
            m4: '—',
            m5: '[I WILL FILL IN]',
          },
        },
      ],
      significanceLegend: 'Standard errors in parentheses. * p < 0.10, ** p < 0.05, *** p < 0.01.',
    },
  ],

  references: [
    {
      id: 'ref-workbook',
      category: 'Primary Data',
      citationText:
        'Author-compiled thesis dataset workbook: All Data for Housing Burden.xlsx (17 Philippine regions, 2009–2023). [I WILL FILL IN — Add exact PSA FIES, GRDP, CPI, and Census citations below]',
    },
    {
      id: 'ref-placeholder-1',
      category: 'Primary Data',
      citationText:
        '[I WILL FILL IN — Philippine Statistics Authority (PSA). Family Income and Expenditure Survey (FIES) 2009, 2012, 2015, 2018, 2021, 2023.]',
    },
    {
      id: 'ref-placeholder-2',
      category: 'Primary Data',
      citationText:
        '[I WILL FILL IN — Philippine Statistics Authority (PSA). Gross Regional Domestic Product (GRDP) and Regional Inflation Series, 2013–2023.]',
    },
    {
      id: 'ref-placeholder-3',
      category: 'Primary Data',
      citationText:
        '[I WILL FILL IN — Philippine Statistics Authority (PSA). Census of Population and Housing (2010, 2015, 2020, 2024).]',
    },
    {
      id: 'ref-placeholder-4',
      category: 'Literature',
      citationText:
        '[I WILL FILL IN — Add peer-reviewed literature, housing affordability references, and econometric methodology citations here.]',
    },
  ],
};
