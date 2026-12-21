export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy</h1>
      <p>What Clara keeps, where it goes, and how you control it.</p>
      <h2>What is kept</h2>
      <ul>
        <li>Your name, email address and sign-in details. Passwords are stored only as a hash.</li>
        <li>Your conversations, tasks, schedules, projects, designs and the files Clara makes for you.</li>
        <li>What you let Clara remember. You can read, change and delete it in Settings, under Memory.</li>
        <li>Model provider keys you add, and access to apps you connect. Provider keys are encrypted.</li>
        <li>The last screen of Clara's browser, for a task that uses it.</li>
      </ul>
      <h2>Where it goes</h2>
      <ul>
        <li>The words and files a task needs go to the model provider that answers it.</li>
        <li>Clara reads and writes in an app only after you connect it, within the access you gave.</li>
        <li>A share link shows one file or one design to anyone who has it, for seven days.</li>
      </ul>
      <h2>Your controls</h2>
      <ul>
        <li>Disconnect any app under Connections.</li>
        <li>Delete memories, provider keys and connected devices in Settings.</li>
        <li>Choose how often Clara asks you first in Settings, under Autonomy.</li>
      </ul>
    </>
  );
}
