import SetupForm from "./setup-form";

export default function Home() {
  return (
    <main>
      <h1>Apple MCP Connector</h1>
      <p>
        Lets Claude read and update your Apple <strong>Calendar</strong>, <strong>Reminders</strong> and{" "}
        <strong>Notes</strong>. Claude talks to this server; a small agent on your Mac picks up each request and
        runs it locally with AppleScript, so your data never has to sync anywhere new.
      </p>

      <h2>1. Create your connector</h2>
      <SetupForm />

      <h2>2. Install the Mac agent</h2>
      <p>
        Run the install command shown above in Terminal on the Mac that has your Calendar, Reminders and Notes.
        macOS will ask for permission to control each app the first time it is used: click <em>OK</em>. The
        agent starts at login and keeps running in the background.
      </p>

      <h2>3. Add it to Claude</h2>
      <p>
        In Claude, open <em>Settings → Connectors → Add custom connector</em>, give it a name like
        &ldquo;Apple&rdquo; and paste the connector URL. Then just ask, for example: &ldquo;Add lunch with Sam
        to my calendar Friday at noon, remind me to book the table on Thursday, and add a note with
        restaurant ideas.&rdquo;
      </p>
    </main>
  );
}
