// resources/webviews/openfpgaloader/script.ts
import {
  provideVSCodeDesignSystem,
  vsCodeButton,
  vsCodeTextField,
  vsCodeCheckbox,
  vsCodeSelect
} from "@vscode/webview-ui-toolkit";
provideVSCodeDesignSystem().register(
  vsCodeButton(),
  vsCodeTextField(),
  vsCodeCheckbox(),
  vsCodeSelect()
);
provideVSCodeDesignSystem().register(
  vsCodeButton(),
  vsCodeTextField(),
  vsCodeCheckbox(),
  vsCodeSelect()
);
var vscode = acquireVsCodeApi();
var btnDetect = document.getElementById("btn-detect");
var btnRefresh = document.getElementById("btn-refresh");
var selectDevice = document.getElementById("select-device");
var selectBoard = document.getElementById("select-board");
var bitstreamFile = document.getElementById("bitstream-file");
var btnSelectFile = document.getElementById("btn-select-file");
var btnProgram = document.getElementById("btn-program");
var progressBar = document.getElementById("progress-bar");
var progressText = document.getElementById("progress-text");
var statusArea = document.getElementById("status-area");
var frequencyInput = document.getElementById("frequency-input");
var verboseCheckbox = document.getElementById("verbose-checkbox");
btnDetect.addEventListener("click", () => {
  updateStatus("Detecting devices...", "info");
  vscode.postMessage({ command: "detect" });
});
btnRefresh.addEventListener("click", () => {
  updateStatus("Refreshing...", "info");
  vscode.postMessage({ command: "refresh" });
});
btnSelectFile.addEventListener("click", () => {
  vscode.postMessage({ command: "open_file_dialog" });
});
selectDevice.addEventListener("change", () => {
  const device = selectDevice.options[selectDevice.selectedIndex];
  if (device && device.value) {
    updateStatus("Detecting boards...", "info");
    vscode.postMessage({ command: "list_boards", device: device.value });
  }
});
selectBoard.addEventListener("change", () => {
  checkReady();
});
bitstreamFile.addEventListener("input", () => {
  checkReady();
});
btnProgram.addEventListener("click", () => {
  const device = selectDevice.options[selectDevice.selectedIndex].value;
  const board = selectBoard.options[selectBoard.selectedIndex].value;
  const filePath = bitstreamFile.value;
  const frequency = frequencyInput.value ? parseInt(frequencyInput.value, 10) : void 0;
  const verbose = verboseCheckbox.checked;
  updateStatus("Programming...", "info");
  vscode.postMessage({
    command: "program",
    device,
    board,
    filePath,
    options: {
      frequency,
      verbose
    }
  });
});
window.addEventListener("message", (event) => {
  const message = event.data;
  switch (message.command) {
    case "update-devices":
      updateDeviceDropdown(message.devices);
      break;
    case "update-boards":
      updateBoardDropdown(message.boards);
      break;
    case "progress":
      updateProgress(message.percent);
      break;
    case "status":
      updateStatus(message.message, message.type);
      break;
    case "file_selected":
      bitstreamFile.value = message.path;
      checkReady();
      break;
  }
});
function updateDeviceDropdown(devices) {
  selectDevice.innerHTML = '<option value="" disabled selected>Select a device</option>';
  devices.forEach((d) => {
    const option = document.createElement("option");
    option.value = d.value;
    option.textContent = d.label;
    selectDevice.appendChild(option);
  });
  updateStatus("Devices detected.", "success");
  checkReady();
}
function updateBoardDropdown(boards) {
  selectBoard.innerHTML = '<option value="" disabled selected>Select a board</option>';
  boards.forEach((b) => {
    const option = document.createElement("option");
    option.value = b.value;
    option.textContent = b.label;
    selectBoard.appendChild(option);
  });
  updateStatus("Boards listed.", "success");
  checkReady();
}
function updateProgress(percent) {
  progressBar.style.width = `${percent}%`;
  progressText.textContent = `${Math.round(percent)}%`;
  if (percent >= 100) {
    checkReady();
  }
}
function updateStatus(message, type) {
  statusArea.textContent = message;
  statusArea.className = `alert alert-${type}`;
}
function checkReady() {
  const isDeviceSelected = selectDevice.value !== "";
  const isBoardSelected = selectBoard.value !== "";
  const isFileEntered = bitstreamFile.value.trim() !== "";
  btnProgram.disabled = !(isDeviceSelected && isBoardSelected && isFileEntered);
}
