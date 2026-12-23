// Builds "RezPoint Checklist", the shortcut the Mac helper runs to make real
// checklists in Apple Notes. AppleScript can't make them; Notes' own Shortcuts
// actions can.
//
//   node scripts/build-checklist-shortcut.mjs          print the shortcut as JSON
//   node scripts/build-checklist-shortcut.mjs --sign   sign it and write public/agent/rezpoint-checklist.shortcut
//
// Signing needs a Mac signed in to iCloud. Apple's certificate in the signed file
// lasts about a year, so sign it again before it runs out (see the README).
//
// The helper passes a JSON file and reads the text that comes back:
//   { op: "check" }                                  -> READY
//   { op: "create", title, markdown }                -> CREATED, then the note as Markdown
//   { op: "append", title, after, before, markdown } -> APPENDED, then the note as Markdown
//                                                       or NOT_FOUND and how many notes matched
// Shortcuts can't look a note up by its AppleScript id, so "append" finds it by title
// and creation time (after/before, UTC). Run by hand, without input, the shortcut
// only asks for access to Notes and says when it's ready.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../public/agent/rezpoint-checklist.shortcut", import.meta.url));

// Comparison codes used by Shortcuts' If and Find actions.
const IS = 4;
const IS_NOT = 5;
const CONTAINS = 99;
const HAS_NO_VALUE = 101;
const IS_BETWEEN = 1003;

function build() {
  const actions = [];
  let n = 0;
  const id = () => `5A1C0DE0-0000-4000-8000-${String(++n).padStart(12, "0")}`;

  const add = (identifier, params, name = "Output") => {
    const UUID = id();
    actions.push({ WFWorkflowActionIdentifier: identifier, WFWorkflowActionParameters: { UUID, ...params } });
    return { UUID, name };
  };
  const addNotes = (identifier, intent, params) =>
    add(
      identifier,
      {
        AppIntentDescriptor: {
          BundleIdentifier: "com.apple.Notes",
          Name: "Notes",
          TeamIdentifier: "0000000000",
          AppIntentIdentifier: intent,
          ActionRequiresAppInstallation: true,
        },
        ...params,
      },
      "Note",
    );

  // References to other actions' output, and text that contains them.
  const attachment = (Value) => ({ WFSerializationType: "WFTextTokenAttachment", Value });
  const ref = (action, ...Aggrandizements) =>
    attachment({
      Type: "ActionOutput",
      OutputUUID: action.UUID,
      OutputName: action.name,
      ...(Aggrandizements.length ? { Aggrandizements } : {}),
    });
  const AS_TEXT = { Type: "WFCoercionVariableAggrandizement", CoercionItemClass: "WFStringContentItem" };
  const AS_MARKDOWN = { Type: "WFPropertyVariableAggrandizement", PropertyName: "markdownStringContent" };
  const INPUT = attachment({ Type: "ExtensionInput" });
  const text = (...parts) => {
    let string = "";
    const attachmentsByRange = {};
    for (const part of parts) {
      if (typeof part !== "string") attachmentsByRange[`{${string.length}, 1}`] = part.Value;
      string += typeof part === "string" ? part : "\uFFFC";
    }
    return { WFSerializationType: "WFTextTokenString", Value: { string, attachmentsByRange } };
  };

  const when = (subject, WFCondition, value, body) => {
    const GroupingIdentifier = id();
    const block = (params) => add("is.workflow.actions.conditional", { GroupingIdentifier, ...params });
    block({ WFControlFlowMode: 0, WFInput: { Type: "Variable", Variable: subject }, WFCondition, ...value });
    body();
    block({ WFControlFlowMode: 2 });
  };
  const stopWith = (...parts) => add("is.workflow.actions.output", { WFOutput: text(...parts) });
  const findNotes = (rows, params) =>
    addNotes("is.workflow.actions.filter.notes", "notes", {
      WFContentItemFilter: {
        WFSerializationType: "WFContentPredicateTableTemplate",
        Value: {
          WFActionParameterFilterPrefix: 1, // match all rows
          WFContentPredicateBoundedDate: false,
          WFActionParameterFilterTemplates: rows.map((row) => ({ Removable: true, ...row })),
        },
      },
      ...params,
    });
  // Looking up any one note is enough for macOS to ask for access.
  const askForAccess = () => findNotes([], { WFContentItemLimitEnabled: true, WFContentItemLimitNumber: 1 });

  add("is.workflow.actions.comment", {
    WFCommentActionText:
      "RezPoint uses this shortcut to make checklists in Notes and add to them when you ask Claude. Keep it named “RezPoint Checklist”.",
  });
  when(INPUT, HAS_NO_VALUE, {}, () => {
    askForAccess();
    add("is.workflow.actions.alert", {
      WFAlertActionTitle: "RezPoint Checklist is ready",
      WFAlertActionMessage: "Claude can now make checklists in Notes and add to them. You don’t need to run this shortcut yourself.",
      WFAlertActionCancelButtonShown: false,
    });
    add("is.workflow.actions.exit", {});
  });

  const request = add("is.workflow.actions.detect.dictionary", { WFInput: INPUT }, "Dictionary");
  const value = (WFDictionaryKey) =>
    add(
      "is.workflow.actions.getvalueforkey",
      { WFGetDictionaryValueType: "Value", WFDictionaryKey, WFInput: ref(request) },
      "Dictionary Value",
    );
  const op = value("op");
  const title = value("title");
  const markdown = value("markdown");
  const onOp = (name, body) => when(ref(op, AS_TEXT), IS, { WFConditionalActionString: name }, body);

  onOp("check", () => {
    askForAccess();
    stopWith("READY");
  });

  // Create Note and Append to Note predate App Intents. Notes ignores the App Intents
  // names of their text (seen on macOS 27.3) and reads the older WF… ones, so set both.
  onOp("create", () => {
    const contents = text(ref(markdown));
    const note = addNotes("com.apple.mobilenotes.SharingExtension", "CreateNoteLinkAction", {
      name: text(ref(title)),
      contents,
      WFCreateNoteInput: contents,
      interpretAsMarkdown: true,
      OpenWhenRun: false,
    });
    stopWith("CREATED\n", ref(note, AS_MARKDOWN));
  });

  onOp("append", () => {
    const date = (key) => add("is.workflow.actions.detect.date", { WFInput: ref(value(key)) }, "Dates");
    const after = date("after");
    const before = date("before");
    const note = findNotes([
      { Property: "Name", Operator: CONTAINS, Values: { String: text(ref(title)) } },
      { Property: "Creation Date", Operator: IS_BETWEEN, Values: { Date: ref(after), AnotherDate: ref(before) } },
    ]);
    const count = add("is.workflow.actions.count", { WFCountType: "Items", Input: ref(note) }, "Count");
    when(ref(count), IS_NOT, { WFNumberValue: 1 }, () => stopWith("NOT_FOUND ", ref(count)));
    const addition = text(ref(markdown));
    addNotes("is.workflow.actions.appendnote", "AppendToNoteLinkAction", {
      operation: "append",
      entity: ref(note),
      WFNote: ref(note),
      text: addition,
      WFInput: addition,
      interpretAsMarkdown: true,
    });
    stopWith("APPENDED\n", ref(note, AS_MARKDOWN));
  });

  return {
    WFWorkflowClientVersion: "4018.0.4",
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: "900",
    WFWorkflowIcon: { WFWorkflowIconStartColor: 4274264319, WFWorkflowIconGlyphNumber: 61440 }, // yellow, like Notes
    WFWorkflowTypes: [],
    WFQuickActionSurfaces: [],
    WFWorkflowInputContentItemClasses: ["WFGenericFileContentItem", "WFStringContentItem"],
    WFWorkflowOutputContentItemClasses: [],
    WFWorkflowImportQuestions: [],
    WFWorkflowHasShortcutInputVariables: true,
    WFWorkflowHasOutputFallback: false,
    WFWorkflowActions: actions,
  };
}

const json = JSON.stringify(build(), null, 1);
if (process.argv.includes("--sign")) {
  const dir = mkdtempSync(join(tmpdir(), "rezpoint-shortcut-"));
  try {
    const source = join(dir, "source.json");
    const unsigned = join(dir, "unsigned.shortcut");
    writeFileSync(source, json);
    execFileSync("/usr/bin/plutil", ["-convert", "binary1", "-o", unsigned, source]);
    // "anyone": Apple signs it, so anyone can add it and the file doesn't say who made it.
    execFileSync("/usr/bin/shortcuts", ["sign", "--mode", "anyone", "--input", unsigned, "--output", OUT]);
  } finally {
    rmSync(dir, { recursive: true });
  }
  console.log(`Wrote ${OUT}`);
} else {
  console.log(json);
}
