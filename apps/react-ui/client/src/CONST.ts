const GH_OWNER = "PetrCala";
const GH_REPO_UI = "maive-ui";

const GH_REPO_PACKAGE = "MAIVE";
const GH_REPO_PACKAGE_ORG = "PetrCala/MAIVE"; // meta-analysis-es/maive
const GH_R_SCRIPTS_PATH = "apps/lambda-r-backend/r_scripts";
// Branch the deployed code is cut from; the ref reproducibility links fall
// back to when the deployment did not record its commit hash (#555).
const GH_DEFAULT_BRANCH = "master";

const CONST = {
  APP_DISPLAY_NAME: "EasyMeta",

  CREATOR: "Petr Čala",
  CREATOR_EMAIL: "61505008@fsv.cuni.cz",
  PROJECT_LEAD: "Tomáš Havránek",
  INSTITUTION_NAME: "Charles University",

  GITHUB: {
    OWNER: GH_OWNER,
    REPO_UI: GH_REPO_UI,
    REPO_PACKAGE: GH_REPO_PACKAGE,
    REPO_PACKAGE_ORG: GH_REPO_PACKAGE_ORG,
    R_SCRIPTS_PATH: GH_R_SCRIPTS_PATH,
    DEFAULT_BRANCH: GH_DEFAULT_BRANCH,
  },

  LINKS: {
    MAIVE: {
      WEBSITE: "https://meta-analysis.cz/maive/",
      PAPER: "https://doi.org/10.1038/s41467-025-63261-0",
      CRAN: "https://cran.r-project.org/web/packages/MAIVE/index.html",
      GITHUB: `https://github.com/${GH_REPO_PACKAGE_ORG}`,
    },
    RTMA: {
      // Mathur (2024), Research Synthesis Methods: the published RTMA paper.
      // Cite this, not the OSF preprint it superseded.
      PAPER: "https://doi.org/10.1002/jrsm.1701",
      PHACKING_CRAN: "https://doi.org/10.32614/CRAN.package.phacking",
    },
    // The method papers behind a conventional (WLS) run (#597).
    PET_PEESE: {
      // Stanley & Doucouliagos (2014), Research Synthesis Methods.
      PAPER: "https://doi.org/10.1002/jrsm.1095",
    },
    EK: {
      // Bom & Rachinger (2019), Research Synthesis Methods.
      PAPER: "https://doi.org/10.1002/jrsm.1352",
    },
    APP: {
      // Canonical public address of this app. `www.easymeta.org`,
      // `spuriousprecision.com` and `maive.eu` (apex and www on both) redirect
      // here, and every page's <link rel="canonical"> is built from it
      // (CanonicalLink.tsx).
      // Deliberately separate from LINKS.MAIVE.WEBSITE, which is the MAIVE
      // *method's* page and is not this application.
      WEBSITE: "https://easymeta.org",
    },
    APP_GITHUB: {
      HOMEPAGE: `https://github.com/${GH_OWNER}/${GH_REPO_UI}`,
      ISSUES: `https://github.com/${GH_OWNER}/${GH_REPO_UI}/issues`,
    },
    PUBLIC_API: {
      // Branded hostname for the public /v1 model API (see docs/PUBLIC_API.md).
      BASE_URL: "https://api.maive.eu",
      // In-app docs page. Kept off /api, which is the Next.js API-routes namespace.
      DOCS_ROUTE: "/api-docs",
      SPEC: `https://github.com/${GH_OWNER}/${GH_REPO_UI}/blob/master/docs/api/openapi.yaml`,
      GUIDE: `https://github.com/${GH_OWNER}/${GH_REPO_UI}/blob/master/docs/PUBLIC_API.md`,
      // The spec served from the API host itself (#555), so a client can
      // discover the contract without a GitHub hint.
      SPEC_URL: "https://api.maive.eu/openapi.yaml",
    },
    // Machine-readable discovery files served by the app (#555). Both are
    // rendered by API routes from the same constants and citation registry
    // as the rest of the UI, so they cannot drift from it.
    DISCOVERY: {
      LLMS_TXT: "https://easymeta.org/llms.txt",
      AGENT_MD: "https://easymeta.org/agent.md",
      OPENAPI_YAML: "https://easymeta.org/openapi.yaml",
    },
    APPLICATIONS_URL: "https://meta-analysis.cz/",
    CREATOR_URL: `https://github.com/${GH_OWNER}`,
    PROJECT_LEAD_URL: "https://www.tomashavranek.cz/",
    CONTACT_WEBSITE_URL: "https://irsova.com/",
    INSTITUTION_URL: "https://ies.fsv.cuni.cz/en",
  },

  REPRODUCIBILITY: {
    DEFAULTS: {
      // Nothing in the repo records the R version the image was built with, so
      // get-version-info needs a literal to fall back to.
      R_VERSION: "4.4.1",
      // Must equal the versions pinned in
      // apps/lambda-r-backend/r_scripts/r-packages.txt, which is what the
      // backend image actually installs. rPackagePins.test.ts fails the
      // build if the two drift apart.
      PHACKING_VERSION: "0.2.1",
      // clubSandwich supplies the cluster-robust covariance estimator behind
      // every MAIVE standard error, so a MAIVE reproducibility package pins it
      // the way an RTMA one pins phacking (#576).
      CLUBSANDWICH_VERSION: "0.7.0",
      // No MAIVE tag default here, deliberately. The tag is committed to
      // package.json (`maiveTag`) by scripts/set-maive-tag.sh alongside
      // release.yml, and get-version-info reads it from there. A third copy
      // would be one more thing to keep in sync, and a stale one silently pins
      // reproducibility packages to a MAIVE version the backend cannot run.
    },
  },

  // Async runs. TTL_SECONDS is the authoritative server-side DynamoDB record
  // lifetime (set when a job is queued); the client uses TTL_MS to decide when a
  // run that is missing from the backend is genuinely expired vs. transiently
  // absent. Single source of truth shared by the API route and the client.
  RUNS: {
    TTL_SECONDS: 48 * 60 * 60, // 48h pickup buffer
    TTL_MS: 48 * 60 * 60 * 1000,
    // Side-by-side comparison bounds. Two is the minimum that compares
    // anything; three is where the columns stop being readable, since each
    // card carries the full result summary rather than a single number.
    COMPARE_MIN: 2,
    COMPARE_MAX: 3,
  },

  MODEL_TYPES: {
    MAIVE: "MAIVE",
    WAIVE: "WAIVE",
    WLS: "WLS",
    RTMA: "RTMA",
    RDT: "RDT",
  },
  MAIVE_METHODS: {
    PET: "PET",
    PEESE: "PEESE",
    PET_PEESE: "PET-PEESE",
    EK: "EK",
  },
  ALERT_TYPES: {
    WARNING: "warning",
    INFO: "info",
    ERROR: "error",
    SUCCESS: "success",
  },
  WEIGHT_OPTIONS: {
    EQUAL_WEIGHTS: {
      VALUE: "equal_weights",
      TEXT: "Equal Weights",
    },
    STANDARD_WEIGHTS: {
      VALUE: "standard_weights",
      TEXT: "Standard Weights",
    },
    ADJUSTED_WEIGHTS: {
      VALUE: "adjusted_weights",
      TEXT: "Adjusted Weights",
    },
    STUDY_WEIGHTS: {
      VALUE: "study_weights",
      TEXT: "Study Weights",
    },
  },
  STANDARD_ERROR_TREATMENTS: {
    NOT_CLUSTERED: {
      VALUE: "not_clustered",
      TEXT: "Not Clustered",
    },
    CLUSTERED: {
      VALUE: "clustered",
      TEXT: "Clustered",
    },
    CLUSTERED_CR2: {
      VALUE: "clustered_cr2",
      TEXT: "Clustered CR2",
    },
    BOOTSTRAP: {
      VALUE: "bootstrap",
      TEXT: "Bootstrap",
    },
  },
  // Thresholds the results page uses to decide when an RTMA fit is worth
  // warning about (#480). See getRtmaDiagnosticWarnings in
  // src/utils/rtmaDiagnostics.ts for how each one is applied.
  RTMA_DIAGNOSTICS: {
    // Above this, the chains have not converged on the same distribution.
    // 1.01 is the current Stan recommendation (Vehtari et al., 2021).
    MAX_R_HAT: 1.01,
    // phacking runs 4 chains, and the usual guidance is at least 100
    // effectively independent draws per chain.
    MIN_N_EFF: 400,
    // RTMA is fitted only to the not-affirmative estimates, so this, not k, is
    // the sample size the model actually has. Below this the posterior is
    // driven mostly by the prior.
    MIN_NONAFFIRMATIVE_COUNT: 10,
  },
  LARGE_DATASET_ROW_THRESHOLD: 500,
  // Above this many rows (k), an RTMA run is gated out of the synchronous
  // request path (#528): the interactive p-hacking correction cannot finish
  // before the Lambda timeout at that size, so the run must go through the
  // background queue, and when queuing is unavailable it is not submitted.
  RTMA_SYNC_ROW_LIMIT: 100,
  MOCK_DATA_ROWS_MIN: 9, // At least 3 studies with 3 observations each
  MOCK_DATA_ROWS_MAX: 200,
  // NOTE: Update the descriptive copy in apps/lambda-r-backend/r_scripts/funnel_plot.R (ADJUSTED_POINT_MIN_SCALE) when this value changes.
  ADJUSTED_POINT_MIN_SCALE: 0.1,
  DEMO_MOCK_DATA_NAME: "Mock Data 4",
} as const;

export default CONST;
