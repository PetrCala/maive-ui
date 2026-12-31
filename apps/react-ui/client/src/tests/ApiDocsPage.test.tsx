import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import ApiDocsPage from "@src/pages/api-docs";
import Footer from "@components/Footer";
import CONST from "@src/CONST";

// GoBackButton uses the Pages-Router useRouter (next/router), which the global
// setup (next/navigation only) does not cover.
vi.mock("next/router", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("ApiDocsPage", () => {
  it("documents the base URL and every endpoint", () => {
    render(<ApiDocsPage />);

    expect(
      screen.getAllByText(CONST.LINKS.PUBLIC_API.BASE_URL).length,
    ).toBeGreaterThan(0);

    const table = within(
      screen.getByRole("table", { name: "Public API endpoints" }),
    );
    const endpoints = [
      "POST /v1/run-model",
      "POST /v1/run-rtma",
      "POST /v1/runs",
      "GET /v1/runs/{jobId}",
      "GET /v1/health",
    ];
    endpoints.forEach((endpoint) => {
      expect(table.getByText(endpoint)).toBeInTheDocument();
    });
  });

  it("states that the API is anonymous and steers callers to async", () => {
    render(<ApiDocsPage />);

    expect(
      screen.getByText(/free and anonymous: no accounts, no API keys/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Synchronous or asynchronous" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Async is the recommended default/i),
    ).toBeInTheDocument();
  });

  it("links out to the OpenAPI spec as the source of truth", () => {
    render(<ApiDocsPage />);

    expect(
      screen.getByRole("link", { name: /OpenAPI 3 spec/i }),
    ).toHaveAttribute("href", CONST.LINKS.PUBLIC_API.SPEC);
  });

  it("surfaces the MAIVE, PET-PEESE, EK and RTMA citations", () => {
    render(<ApiDocsPage />);

    expect(
      screen.getByText(
        /Irsova, Z., Bom, P\.R\.D\., Havranek, T\., & Rachinger, H\. \(2025\)/,
      ),
    ).toBeInTheDocument();
    // A WLS run is conventional PET-PEESE or EK, neither of which is the
    // MAIVE paper's method (#597).
    expect(
      screen.getByText(/Stanley, T\. D\., & Doucouliagos, H\. \(2014\)/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Bom, P\. R\. D\., & Rachinger, H\. \(2019\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Mathur, M\. B\. \(2024\)/)).toBeInTheDocument();
    expect(
      screen.getByText(/phacking: Sensitivity Analysis for p-Hacking/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /For WLS and RTMA runs, please also cite the MAIVE paper as the application/,
      ),
    ).toBeInTheDocument();

    const paperLinks = screen.getAllByRole("link", { name: /paper/i });
    expect(paperLinks.map((link) => link.getAttribute("href"))).toEqual([
      CONST.LINKS.MAIVE.PAPER,
      CONST.LINKS.PET_PEESE.PAPER,
      CONST.LINKS.EK.PAPER,
      CONST.LINKS.RTMA.PAPER,
    ]);
    expect(screen.getByRole("link", { name: /package/i })).toHaveAttribute(
      "href",
      CONST.LINKS.RTMA.PHACKING_CRAN,
    );
  });

  it("switches the example language when a tab is selected", () => {
    render(<ApiDocsPage />);

    const tablist = screen.getByRole("tablist", {
      name: "Synchronous run example",
    });
    const pythonTab = within(tablist).getByRole("tab", {
      name: "Python (requests)",
    });
    expect(pythonTab).toHaveAttribute("aria-selected", "false");

    fireEvent.click(pythonTab);

    expect(pythonTab).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("button", {
        name: /Copy Synchronous run example, Python \(requests\)/i,
      }),
    ).toBeInTheDocument();
  });
});

describe("Footer", () => {
  it("links to the API docs page", () => {
    render(<Footer />);

    expect(screen.getByRole("link", { name: "API" })).toHaveAttribute(
      "href",
      CONST.LINKS.PUBLIC_API.DOCS_ROUTE,
    );
  });

  it("credits the creator and the project lead", () => {
    render(<Footer />);

    expect(screen.getByText(/Created by/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: CONST.CREATOR })).toHaveAttribute(
      "href",
      CONST.LINKS.CREATOR_URL,
    );
    expect(screen.getByText(/Idea and project lead:/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: CONST.PROJECT_LEAD }),
    ).toHaveAttribute("href", CONST.LINKS.PROJECT_LEAD_URL);
  });
});
