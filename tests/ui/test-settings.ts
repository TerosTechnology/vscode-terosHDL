// Check that the global settings menu opens a webview/tab

import { expect } from "chai";
import { By, EditorView, WebView } from "vscode-extension-tester";
import { getReadyWorkbench, registerGlobalCleanup, runCommand } from "./helpers";

describe("TerosHDL Global Settings", () => {
  before(async () => {
    await getReadyWorkbench();
  });

  registerGlobalCleanup();

  it("opens the global settings editor tab", async function () {
    this.timeout(30000);
    const editorView = new EditorView();

    await runCommand("teroshdl.configuration.global");

    await editorView.getDriver().wait(async () => {
      const titles = await editorView.getOpenEditorTitles();
      return titles.some((title) => title.includes("TerosHDL Global Settings"));
    }, 15000, "Global settings webview did not open");

    expect(await editorView.getOpenEditorTitles()).to.satisfy((titles: string[]) =>
      titles.some((title) => title.includes("TerosHDL Global Settings"))
    );
  });

  const TABLE = "linter-vhdlls-libraries";

  // Open the settings, run the action inside the page and leave the page
  async function inLibrariesTable<T>(action: (view: WebView) => Promise<T>): Promise<T> {
    await runCommand("teroshdl.configuration.global");
    const editorView = new EditorView();
    await editorView.getDriver().wait(async () => (await editorView.getOpenEditorTitles())
      .some((title) => title.includes("TerosHDL Global Settings")), 15000, "Settings did not open");
    const view = await editorView.openEditor("TerosHDL Global Settings") as unknown as WebView;
    await view.switchToFrame(15000);
    try {
      await clickButton(view, "#btn-linter-vhdlls");
      return await action(view);
    } finally {
      await view.switchBack();
    }
  }

  // Everything is read at once because the page can be reloaded in the meantime
  async function getRows(view: WebView): Promise<string[][]> {
    return view.getDriver().executeScript(`return Array.from(document.querySelectorAll("#${TABLE} tbody tr"))
      .map((row) => Array.from(row.querySelectorAll("input")).map((input) => input.value));`);
  }

  async function waitForRows(view: WebView, expected: string[][]): Promise<void> {
    await view.getDriver().wait(async () => JSON.stringify(await getRows(view)) === JSON.stringify(expected),
      15000, `The table does not have the rows ${JSON.stringify(expected)}`);
  }

  // Clicked from the page because in a small window other elements can be over the button
  async function clickButton(view: WebView, selector: string): Promise<void> {
    await view.getDriver().executeScript("arguments[0].click()", await view.findWebElement(By.css(selector)));
  }

  async function addRow(view: WebView): Promise<void> {
    await clickButton(view, `button[onclick="add_table_row('${TABLE}')"]`);
  }

  async function removeAllRows(view: WebView): Promise<void> {
    for (let rows = (await getRows(view)).length; rows > 0; rows--) {
      await clickButton(view, `#${TABLE} .setting-table-remove-button`);
    }
    await waitForRows(view, []);
  }

  // The empty rows are not saved, so when the new one disappears the settings are already saved
  async function applyAndWait(view: WebView, expected: string[][]): Promise<void> {
    await addRow(view);
    await waitForRows(view, [...expected, ["", ""]]);
    await clickButton(view, 'button[onclick="send_config(event)"]');
    await waitForRows(view, expected);
  }

  it("adds, saves and removes the external libraries", async function () {
    this.timeout(90000);
    // The quotes and the HTML must be saved as they are
    const library = ["UNISIM", `/opt/<b>it's "x"</b>/*.vhd`];

    await inLibrariesTable(async (view) => {
      // A previous try of the test can leave some rows
      await removeAllRows(view);
      await addRow(view);
      const inputs = await view.findWebElements(By.css(`#${TABLE} tbody tr:first-child input`));
      await inputs[0].sendKeys(library[0]);
      await inputs[1].sendKeys(library[1]);
      await applyAndWait(view, [library]);
    });

    await new EditorView().closeAllEditors();

    await inLibrariesTable(async (view) => {
      await waitForRows(view, [library]);
      await removeAllRows(view);
      await applyAndWait(view, []);
    });

    await new EditorView().closeAllEditors();

    await inLibrariesTable(async (view) => waitForRows(view, []));
  });
});
