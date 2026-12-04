/**
 * CENTRALIZED THESIS CONFIGURATION
 * ---------------------------------------------------------------------------
 * Active study period: 2013–2023 (11 years × 17 Philippine regions = 187 observations).
 * Active variables: Housing Burden, GRDP per capita, Real GRDP, Total Population.
 * Regional Inflation was excluded from the website and final study specification.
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
  unitDisplay: string;
  unitConfirmed: boolean;
  definition: string;
  constructionNote: string;
}

export interface RegressionCoefficientRow {
  variableLabel: string;
  variableNote?: string;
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
    thesisTitle: 'Regional Housing Burden in the Philippines, 2013–2023',
    subtitle:
      'Interactive overview of housing burden across all 17 Philippine regions (2013–2023) alongside GRDP per capita, Real GRDP, and Total Population.',
    author: '[I WILL FILL IN — Author Full Name]',
    coAuthors: '',
    institution: '[I WILL FILL IN — University / Institution]',
    department: '[I WILL FILL IN — College / Department]',
    degreeProgram: 'Bachelor of Science in Accounting',
    adviser: '[I WILL FILL IN — Thesis Adviser]',
    defenseDate: '[I WILL FILL IN — Month Year]',
    version: '2.0.0',
    siteUrl: 'https://housing-burden-ph.vercel.app',
  },

  citation: {
    style: 'APA 7',
    styleNote:
      '[I WILL FILL IN — Confirm APA 7 or specify preferred house style in thesisConfig.ts]',
  },

  researchQuestion: {
    primary: '[I WILL FILL IN — Primary thesis research question]',
    subQuestions: [
      '[I WILL FILL IN — Sub-question 1: spatial and temporal variation across the 17 Philippine regions, 2013–2023]',
      '[I WILL FILL IN — Sub-question 2: relationship with GRDP per capita, Real GRDP, and regional population, 2013–2023]',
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
      variable: 'population',
      expectedRelationship: '[I WILL FILL IN — Expected sign / direction]',
      statement:
        '[I WILL FILL IN — Hypothesis linking total regional population to regional housing burden]',
    },
  ],

  variables: {
    housingBurden: {
      key: 'housingBurden',
      label: 'Housing Burden',
      shortLabel: 'Housing Burden',
      workbookSource: 'With GRDP per capita, Table 1 (rows 7–17)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: 'Index',
      unitConfirmed: false,
      definition:
        'Regional housing burden index across all 17 Philippine regions (FIES IDs 1–17), derived from PSA Family Income and Expenditure Survey (FIES) series.',
      constructionNote:
        'Within 2013–2023, FIES survey years are 2015, 2018, and 2021; inter-survey years are estimated and 2023 values are identical to 2022 across all 17 regions.',
    },
    grdpPerCapita: {
      key: 'grdpPerCapita',
      label: 'GRDP per Capita',
      shortLabel: 'GRDP per capita',
      workbookSource: 'With GRDP per capita, Table 2 (rows 20–30)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: '₱, current prices',
      unitConfirmed: true,
      definition:
        'Gross Regional Domestic Product per person in Philippine pesos (₱), current prices.',
      constructionNote:
        'Region I (Ilocos Region) is omitted from GRDP per capita charts and averages due to placeholder +1/year workbook values (59,312 to 59,322).',
    },
    realGrdp: {
      key: 'realGrdp',
      label: 'Real GRDP',
      shortLabel: 'Real GRDP',
      workbookSource: 'With Real GRDP, Table 2 (rows 20–30)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: '₱, constant 2018 prices',
      unitConfirmed: true,
      definition:
        'Total Gross Regional Domestic Product in Philippine pesos (₱) at constant 2018 prices (stored in thousand pesos in the workbook).',
      constructionNote:
        'Includes all 17 regions. Workbook values are in thousand pesos (e.g., 4,339,858,704 thousand pesos = ₱4.34 trillion).',
    },
    population: {
      key: 'population',
      label: 'Total Population',
      shortLabel: 'Population',
      workbookSource: 'With GRDP per capita, Projected Mid-Year Population table (rows 47–57)',
      yearsLabel: '2013–2023 (11 years)',
      unitDisplay: 'Persons',
      unitConfirmed: true,
      definition:
        'Projected mid-year regional population (persons), benchmarked to the 2015 and 2020 PSA Population Censuses within 2013–2023.',
      constructionNote:
        'Piecewise linearly interpolated between census benchmark years. Reflects post-NIR 2024 Census boundaries, leaving Western Visayas (Region VI) and Central Visayas (Region VII) with smaller footprints than their pre-NIR Housing Burden and GRDP series.',
    },
  },

  methodologyAuthorSections: {
    researchDesign:
      '[I WILL FILL IN — Describe overall thesis research design, balanced panel scope (17 regions x 11 years, 2013–2023), and why regional panel analysis is appropriate]',
    dataSourcesProvenance:
      '[I WILL FILL IN — Document primary statistical agency sources (PSA FIES, Regional Accounts, Census of Population) and extraction dates]',
    econometricSpecification:
      '[I WILL FILL IN — Specify formal panel regression equation(s) using Housing Burden, GRDP per capita, Real GRDP, and Total Population]',
    sensitivityChecks:
      '[I WILL FILL IN — Document robustness checks: excluding Ilocos in GRDP per capita models, Real GRDP vs. GRDP per capita, restricting to FIES survey years (2015, 2018, 2021), and NIR boundary checks]',
  },

  limitationsAuthorNotes: [
    '[I WILL FILL IN — Additional thesis-specific conceptual, econometric, or data limitations beyond the workbook audit notes]',
  ],

  econometricTables: [
    {
      tableNumber: 'Table 1',
      title: 'Panel Regression Estimates of Regional Housing Burden (2013–2023)',
      subtitle:
        'Publication-ready template for balanced regional panel specifications (N = 17 regions x 11 years = 187 region-years; or 176 excluding Ilocos in GRDP per capita models).',
      dependentVariable: 'Housing Burden Index (or ln Housing Burden) [I WILL FILL IN]',
      panelStructure: 'Balanced regional panel, i = 1..17 (FIES IDs), t = 2013..2023',
      sampleNote:
        'Note: Regional Inflation was excluded from the final study specification due to statistical insignificance. Active 2013–2023 flags (2022–2023 identical values, Ilocos GRDPpc placeholder, Ilocos 2020/2021 repeat, MIMAROPA 2014 spike, 2016–2017 repeats, and NIR population boundary mismatch) are documented in Method & Data.',
      estimationNotes:
        '[I WILL FILL IN — State estimator details, clustered standard errors in parentheses, and exact sample per column.]',
      columns: [
        { id: 'm1', label: '(1) Pooled OLS', sublabel: 'Baseline' },
        { id: 'm2', label: '(2) Fixed Effects', sublabel: 'Region FE' },
        { id: 'm3', label: '(3) Two-Way FE', sublabel: 'Region + Year FE' },
        { id: 'm4', label: '(4) Random Effects', sublabel: 'GLS' },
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
          },
        },
        {
          variableLabel: 'Constant',
          values: {
            m1: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m2: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m3: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
            m4: { estimate: '[I WILL FILL IN]', stdError: '([SE])' },
          },
        },
      ],
      diagnostics: [
        {
          label: 'Region Fixed Effects',
          values: { m1: 'No', m2: 'Yes', m3: 'Yes', m4: 'No' },
        },
        {
          label: 'Year Fixed Effects',
          values: { m1: 'No', m2: 'No', m3: 'Yes', m4: 'No' },
        },
        {
          label: 'Observations (N)',
          values: {
            m1: '187 (or 176)',
            m2: '187 (or 176)',
            m3: '187 (or 176)',
            m4: '187 (or 176)',
          },
        },
        {
          label: 'Regions (i)',
          values: {
            m1: '17 (or 16)',
            m2: '17 (or 16)',
            m3: '17 (or 16)',
            m4: '17 (or 16)',
          },
        },
        {
          label: 'R-squared (Within / Overall)',
          values: {
            m1: '[I WILL FILL IN]',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '[I WILL FILL IN]',
          },
        },
        {
          label: 'F-statistic / Wald chi-sq (p-value)',
          values: {
            m1: '[I WILL FILL IN]',
            m2: '[I WILL FILL IN]',
            m3: '[I WILL FILL IN]',
            m4: '[I WILL FILL IN]',
          },
        },
        {
          label: 'Hausman test (FE vs. RE, p-value)',
          values: {
            m1: '—',
            m2: '[I WILL FILL IN]',
            m3: '—',
            m4: '[I WILL FILL IN]',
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
        'Author-compiled thesis dataset workbook: All Data for Housing Burden.xlsx (17 Philippine regions, balanced 2013–2023 panel).',
    },
    {
      id: 'ref-psa-fies',
      category: 'Primary Data',
      citationText:
        'Philippine Statistics Authority (PSA). Family Income and Expenditure Survey (FIES) series (2015, 2018, 2021).',
    },
    {
      id: 'ref-psa-grdp',
      category: 'Primary Data',
      citationText:
        'Philippine Statistics Authority (PSA). Gross Regional Domestic Product (GRDP) and GRDP per Capita, 2013–2023.',
    },
    {
      id: 'ref-psa-pop',
      category: 'Primary Data',
      citationText:
        'Philippine Statistics Authority (PSA). Census of Population and Housing (2015, 2020, 2024) and Mid-Year Regional Population Projections.',
    },
    {
      id: 'ref-boundaries',
      category: 'Primary Data',
      citationText:
        'Faeldon, J. (2023). Philippines Administrative Boundaries JSON Maps (Release 2023-4q, MIT License), derived from NAMRIA & PSA via UN OCHA Philippines COD-AB (CC BY-IGO).',
      url: 'https://github.com/faeldon/philippines-json-maps/releases/tag/2023-4q',
    },
  ],
};
