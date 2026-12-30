# UX audit

In January 2026 Miroslav Damyanov (Commons Caretakers) reviewed the user experience of TerosHDL.
The review covers the installation, projects, files, code highlighting, documentation and the state machine viewer.

- [Full report (PDF)](teroshdl_ux_audit_report.pdf)

This page tracks what we did with each suggestion. The page numbers are the ones of the report.

## Done

| Suggestion | Page | What changed |
| --- | --- | --- |
| Setting up the external tools is hard, for example make | 8 | Verify Setup now fails when make is missing and links to the install steps. Before, the section could say "Correctly configured" without make. |
| No guidance to choose a project type | 11 | Every type has a description and the Generic project is the recommended one. The option to load a TL-Verilog project was removed because it did nothing. |
| No next step after creating a project | 11 | The new project is selected and a message offers to add the sources. |
| Help to name the project | 11 | There is an example name, and wrong or repeated names show an error while you type. |
| "Source" vs "Library" lacks context | 13 | Both options have a description and Source is the recommended one. |
| Too many ways to import files | 13 | "Browser" is now "Select files..." and it is the recommended option. The others have a description. |
| The top level is not guided | 13 | After adding files to a project without a top level, a message helps to select it. |
| No instant preview of the Markdown comments | 16 | The preview already existed and is updated when the file is saved, but it was hard to know. It is now explained in the walkthrough and in the user documentation. |
| The state machine diagram is hard to zoom | 18 | The diagram fits the panel and the zoom buttons are always visible. |
| Onboarding in general | 4, 8 | New "Get started with TerosHDL" walkthrough in VS Code and a quick start page in the [user documentation](https://terostechnology.github.io/terosHDLdoc/). |

## Not planned

### Explain the meaning of the colors and the VHDL keywords (page 15)

The report suggests explaining in the editor what a process, a signal or an architecture is.
TerosHDL is a tool for people who already know VHDL or Verilog, or who are learning them with a book or a course.
The hover already shows useful information about the code, like declarations and number conversions. Adding a definition to every keyword would make it harder to read for most of the users.

### Do not use only color in the code highlighting (page 15)

TerosHDL only says which type each word has: keyword, comment, string and so on. The colors and the font styles come from the VS Code theme, so we can't change them without breaking the theme that the user chose.
VS Code already has high contrast themes and themes for color blindness, and the style of each type can be changed with the `editor.tokenColorCustomizations` setting.

### Make the state machine viewer easier to find from the code (page 18)

We considered showing a link above the code of each state machine. We are not adding it for now:

- The viewer already has an icon in the editor toolbar, and the new walkthrough has a step for it.
- We would need to analyze every file when it is opened, also for users who never use the viewer.
- The report itself recommends a usability test before changing anything here.

If a test with users shows that they don't find the viewer, we will look at it again.
