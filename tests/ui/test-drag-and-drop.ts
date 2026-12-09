import { expect } from "chai";
import { InputBox, TreeItem, VSBrowser } from "vscode-extension-tester";
import {
  deleteProjectFromTree,
  getReadyWorkbench,
  getTerosHdlControl,
  registerGlobalCleanup,
  runCommand,
  waitForProjectItem,
  waitForQuickPicks
} from "./helpers";

describe("TerosHDL Sources drag and drop", () => {
  const projectName = "state_machine_examples";
  const targetLibrary = "lib_drag_target";

  before(async () => {
    await getReadyWorkbench();
    await deleteProjectFromTree(projectName).catch(() => {
      // The project may not exist yet.
    });
  });

  registerGlobalCleanup();

  after(async function () {
    this.timeout(30000);
    await deleteProjectFromTree(projectName).catch((error) => {
      console.warn(`[cleanup] Could not delete test project: ${error}`);
    });
  });

  it("moves and reorders sources, then preserves both after a window reload", async function () {
    this.timeout(120000);
    await runCommand("teroshdl.view.project.add");

    const typePicker = await InputBox.create(15000);
    await waitForQuickPicks(typePicker);
    const types = await typePicker.getQuickPicks();
    const typeLabels = await Promise.all(types.map((item) => item.getLabel()));
    const exampleType = typeLabels.findIndex((label) => label.toLowerCase().includes("example"));
    expect(exampleType, `No example project option found: ${typeLabels.join(", ")}`).to.be.greaterThan(-1);
    await types[exampleType].select();

    const examplePicker = await InputBox.create(15000);
    await waitForQuickPicks(examplePicker);
    const examples = await examplePicker.getQuickPicks();
    const exampleLabels = await Promise.all(examples.map((item) => item.getLabel()));
    const example = exampleLabels.findIndex((label) => label.toLowerCase().includes("state machine"));
    expect(example, `No state-machine example found: ${exampleLabels.join(", ")}`).to.be.greaterThan(-1);
    await examples[example].select();

    const projectItem = await waitForProjectItem(projectName);
    await projectItem.select();

    await runCommand("teroshdl.view.source.add");
    const addPicker = await InputBox.create(15000);
    await waitForQuickPicks(addPicker);
    const addOptions = await addPicker.getQuickPicks();
    const addLabels = await Promise.all(addOptions.map((item) => item.getLabel()));
    const libraryOption = addLabels.findIndex((label) => label === "Library");
    expect(libraryOption, `No Library option found: ${addLabels.join(", ")}`).to.be.greaterThan(-1);
    await addOptions[libraryOption].select();

    const libraryInput = await InputBox.create(15000);
    await libraryInput.setText(targetLibrary);
    await libraryInput.confirm();

    const sidebar = await getTerosHdlControl().then((control) => control.openView());
    const content = await sidebar.getContent();
    const filesSection = await content.getSection("Files");
    expect(filesSection).to.not.be.undefined;
    await filesSection!.expand();

    const movedSource = await filesSection!.findItem("fsm_0.v (M)") as TreeItem | undefined;
    const libraryItem = await filesSection!.findItem(targetLibrary) as TreeItem | undefined;
    expect(movedSource, "fsm_0.v was not shown in the Sources tree").to.not.be.undefined;
    expect(libraryItem, `${targetLibrary} was not shown in the Sources tree`).to.not.be.undefined;

    await VSBrowser.instance.driver.actions().dragAndDrop(movedSource!, libraryItem!).perform();
    await libraryItem!.expand();
    await libraryItem!.getDriver().wait(async () =>
      (await libraryItem!.findChildItem("fsm_0.v (M)")) !== undefined,
    15000, "fsm_0.v was not moved into the target library");

    const firstSource = await filesSection!.findItem("fsm_0.vhd (M)") as TreeItem | undefined;
    const secondSource = await filesSection!.findItem("fsm_1.vhd (M)") as TreeItem | undefined;
    expect(firstSource, "fsm_0.vhd was not shown in the Sources tree").to.not.be.undefined;
    expect(secondSource, "fsm_1.vhd was not shown in the Sources tree").to.not.be.undefined;
    await VSBrowser.instance.driver.actions().dragAndDrop(secondSource!, firstSource!).perform();

    await filesSection!.getDriver().wait(async () => {
      const visibleLabels = await filesSection!.getVisibleItems()
        .then((items) => Promise.all(items.map((item) => (item as TreeItem).getLabel())));
      return visibleLabels.indexOf("fsm_1.vhd (M)") < visibleLabels.indexOf("fsm_0.vhd (M)");
    }, 15000, "The reordered source was not shown before the window reload");

    await runCommand("workbench.action.reloadWindow");
    await VSBrowser.instance.waitForWorkbench(60000);

    const reloadedProject = await waitForProjectItem(projectName, 40000);
    await reloadedProject.select();
    const reloadedSidebar = await getTerosHdlControl().then((control) => control.openView());
    const reloadedContent = await reloadedSidebar.getContent();
    const reloadedFiles = await reloadedContent.getSection("Files");
    expect(reloadedFiles).to.not.be.undefined;
    await reloadedFiles!.expand();

    const reloadedLibrary = await reloadedFiles!.findItem(targetLibrary) as TreeItem | undefined;
    expect(reloadedLibrary, `${targetLibrary} was not restored after reload`).to.not.be.undefined;
    await reloadedLibrary!.expand();
    expect(await reloadedLibrary!.findChildItem("fsm_0.v (M)")).to.not.be.undefined;

    const visibleLabels = await reloadedFiles!.getVisibleItems()
      .then((items) => Promise.all(items.map((item) => (item as TreeItem).getLabel())));
    expect(visibleLabels.indexOf("fsm_1.vhd (M)")).to.be.lessThan(visibleLabels.indexOf("fsm_0.vhd (M)"));
  });
});
