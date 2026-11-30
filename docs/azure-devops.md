# Azure DevOps: switch the enforcement on

Use this page if the repository your developers work from is hosted in Azure DevOps. For a repository on GitHub, the [README](../README.md) section 2.4 has the same steps.

Laptop set-up and the VS Code settings are the same on both hosts: follow the README. The Copilot policies in README section 2.3 are still set on GitHub, because that is where Copilot licences are managed.

A repository administrator does this once. Until it is done, the check reports problems but does not block a merge.

| Step | Where in Azure DevOps | Detail |
|------|----------------------|--------|
| 1. Create the pipeline | **Pipelines > New pipeline > Azure Repos Git > Existing Azure Pipelines YAML file** | Choose `/azure-pipelines.yml`. Run it once on `main`. |
| 2. Require a pull request | **Project settings > Repositories > your repository > Policies > Branch policies > main** | Set **Require a minimum number of reviewers** to at least 1. |
| 3. Require the pipeline | Same page, **Build Validation > +** | Select the pipeline, **Trigger: Automatic**, **Policy requirement: Required**. |
| 4. Require code-owner review | Same page, **Automatically included reviewers > +** | Add your code owners as **Required** for these paths: `/knowledge/*`, `/.github/*`, `/harness/*`, `/eval/*`, `/.vscode/*`, `/.azuredevops/*`, `/azure-pipelines.yml`, `/README.md`, `/docs/*`, `/Directory.Build.props`, `/Directory.Packages.props`, `/NuGet.config`, `/global.json`. |

The pipeline has three jobs: `harness-check` (the harness unit tests and `check.mjs pr`, using the target branch's copy of the script), `dotnet-test` and `web-test` (Playwright with axe). It runs on Microsoft-hosted `ubuntu-latest` agents, which have PostgreSQL installed and internet access; the `dotnet-test` job starts that PostgreSQL for the integration tests. A self-hosted agent needs Node 20, the .NET SDK, a PostgreSQL server and the Playwright browsers; change the `pool` and the "Start PostgreSQL" step in `azure-pipelines.yml`.

The pull-request template is `.azuredevops/pull_request_template.md`.

Azure DevOps does not read `.github/CODEOWNERS`. Step 4 above does the same job.

This pipeline file has not run on Azure DevOps. Its pull-request step was run by hand in a scratch clone: a clean story branch passes, and a branch that rewrites `harness/check.mjs` is rejected. The first real run is yours.
