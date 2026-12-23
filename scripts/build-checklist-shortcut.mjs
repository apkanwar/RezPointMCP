// Builds "RezPoint Checklist", the shortcut the Mac helper runs to make real
// checklists in Apple Notes, and to rename notes that have more than text in them.
// AppleScript can't make checklists, and loses the ones a note has when it changes the
// text. Notes' own Shortcuts actions can do both.
//
//   node scripts/build-checklist-shortcut.mjs          print the shortcut as JSON
//   node scripts/build-checklist-shortcut.mjs --sign   sign it and write public/agent/RezPoint Checklist.shortcut
//
// Signing needs a Mac signed in to iCloud. Apple's certificate in the signed file
// lasts about a year, so sign it again before it runs out (see the README).
//
// The helper passes a JSON file, { title, after, before, markdown, rename }, and reads the
// text that comes back. Shortcuts can't look a note up by its AppleScript id, so it's found
// by title and creation time (after/before, UTC):
//   OK                 markdown was added to the end of the note
//   RENAMED            rename is the note's title now (macOS 27 or later)
//   OK, then Markdown  neither was given, so this is what the note says now
//   NOT_FOUND 2        how many notes were found, when it isn't exactly one with that title
//
// macOS asks for permission once per action (looking notes up, adding to one, renaming
// one), so each appears only once here. The helper triggers the questions during setup.

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Shortcuts names an added shortcut after its file, and the helper looks for this name.
const OUT = fileURLToPath(new URL("../public/agent/RezPoint Checklist.shortcut", import.meta.url));

// Comparison codes used by Shortcuts' If and Find actions.
const IS = 4;
const CONTAINS = 99;
const HAS_A_VALUE = 100;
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
  const property = (PropertyName) => ({ Type: "WFPropertyVariableAggrandizement", PropertyName });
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

  add("is.workflow.actions.comment", {
    WFCommentActionText:
      "RezPoint uses this shortcut to make checklists in Notes and add to them when you ask Claude. Keep it named “RezPoint Checklist”.",
  });
  when(INPUT, HAS_NO_VALUE, {}, () => {
    add("is.workflow.actions.alert", {
      WFAlertActionTitle: "Nothing to do here",
      WFAlertActionMessage: "RezPoint runs this shortcut for you when you ask Claude for a checklist.",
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
  const date = (key) => add("is.workflow.actions.detect.date", { WFInput: ref(value(key)) }, "Dates");
  const title = value("title");
  const markdown = value("markdown");
  const rename = value("rename");
  const after = date("after");
  const before = date("before");

  const note = addNotes("com.apple.Notes.NoteEntity", "NoteEntity", {
    WFContentItemFilter: {
      WFSerializationType: "WFContentPredicateTableTemplate",
      Value: {
        WFActionParameterFilterPrefix: 1, // match all rows
        WFContentPredicateBoundedDate: false,
        WFActionParameterFilterTemplates: [
          { Property: "Name", Operator: CONTAINS, Removable: true, Values: { String: text(ref(title)) } },
          {
            Property: "Creation Date",
            Operator: IS_BETWEEN,
            Removable: true,
            Values: { Date: ref(after), AnotherDate: ref(before) },
          },
        ],
      },
    },
  });
  const count = add("is.workflow.actions.count", { WFCountType: "Items", Input: ref(note) }, "Count");
  const name = add("is.workflow.actions.gettext", { WFTextActionText: text(ref(note, property("Name"))) }, "Text");

  // Notes ignores the title when no note has it, and then finds any note from that time.
  // So only touch a note that's the single match and really has the title.
  when(ref(count), IS, { WFNumberValue: 1 }, () => {
    when(ref(name), CONTAINS, { WFConditionalActionString: text(ref(title)) }, () => {
      when(ref(markdown), HAS_A_VALUE, {}, () => {
        const addition = text(ref(markdown));
        addNotes("is.workflow.actions.appendnote", "AppendToNoteLinkAction", {
          operation: "append",
          // Both the App Intents names and the older WF… ones: which of them Notes reads
          // isn't documented, and its Create Note action only reads the older one.
          entity: ref(note),
          WFNote: ref(note),
          text: addition,
          WFInput: addition,
          interpretAsMarkdown: true,
        });
        stopWith("OK");
      });
      when(ref(rename), HAS_A_VALUE, {}, () => {
        // The note's title is its first line. This changes that line and nothing else.
        addNotes("com.apple.Notes.UpdateNoteIntent", "UpdateNoteIntent", {
          target: ref(note),
          name: text(ref(rename)),
        });
        stopWith("RENAMED");
      });
      stopWith("OK\n", ref(note, property("Markdown Body")));
    });
  });
  stopWith("NOT_FOUND ", ref(count));

  return {
    WFWorkflowClientVersion: "4018.0.4",
    WFWorkflowMinimumClientVersion: 900,
    WFWorkflowMinimumClientVersionString: "900",
    // The checklist symbol on dark mode's gray. A shortcut can't have a picture as its icon.
    WFWorkflowIcon: { WFWorkflowIconStartColor: 0x2c2c2eff, WFWorkflowIconGlyphNumber: 61587 },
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
