# Screen: Register an asset

Route: `/assets/new`. Page title and heading (h1): "Register an asset".

In this order:

| Element | Text | Notes |
|---------|------|-------|
| Text field | Label "Name" | Required. |
| Text field | Label "Asset tag" | Hint below the label: "For example A-123455". |
| Button | "Register asset" | Submits the form. |

Messages:

| When | Text | Where |
|------|------|-------|
| The name is empty on submit | "Enter a name" | Below the name field, linked to it; focus moves to the field. |
| The API answers 201 | "Asset registered." | A status message above the form. |
| The API answers 409 | "An asset with this tag already exists." | An error message above the form. |

Plain styling only: system font, no colours beyond the browser defaults except for error text, which must meet the contrast needed for WCAG 2.2 AA.
