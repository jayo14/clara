import Link from "next/link";

export const metadata = { title: "Help" };

export default function HelpPage() {
  return (
    <>
      <h1>Help</h1>
      <h2>Starting a task</h2>
      <p>Write what you want done on the home screen, attach any files, and send. Clara plans the work, puts on the hats it needs, and shows you each step.</p>
      <h2>Approvals</h2>
      <p>A honey-coloured card means Clara is waiting for you. Nothing happens until you answer. To be asked more often, change the level under <Link href="/settings/autonomy">Autonomy</Link>.</p>
      <h2>Changing course</h2>
      <p>You can write to Clara while she works. In a run with several agents, type @ and an agent's name to reach just that one.</p>
      <h2>Clara's computer</h2>
      <p>When a task needs a website, Clara opens it in her own browser and you can watch. Choose Take control to use the mouse yourself, and Hand back to Clara when you are done. Clara never types your passwords.</p>
      <h2>Connecting apps</h2>
      <p>
        Open <Link href="/connections">Connections</Link>, choose an app and follow the steps. If an app can't be connected yet, it says what is missing.
      </p>
      <h2>I can't sign in</h2>
      <p>
        <Link href="/forgot-password">Reset your password</Link> with the email you signed up with. If no code arrives, check your spam folder and wait a minute before you ask for another.
      </p>
      <h2>Clara couldn't use my API key</h2>
      <p>
        Check the key under <Link href="/settings/keys">API keys</Link>. It has to be active, with credit left at the provider.
      </p>
    </>
  );
}
