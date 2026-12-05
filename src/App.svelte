<script>
  import { createAppState } from './ui/appState.svelte.js';
  import SetupScreen from './ui/SetupScreen.svelte';
  import EventSettingsScreen from './ui/EventSettingsScreen.svelte';
  import TableList from './ui/TableList.svelte';
  import GuestList from './ui/GuestList.svelte';
  import ShareExportScreen from './ui/ShareExportScreen.svelte';
  import ShareImportPreview from './ui/ShareImportPreview.svelte';

  const app = createAppState();
  app.loadUsage();

  let tab = $state('setup');
</script>

<main>
  <h1>Escort Card Generator</h1>
  <nav>
    <button class:active={tab === 'setup'} onclick={() => (tab = 'setup')}>設定</button>
    <button class:active={tab === 'event'} onclick={() => (tab = 'event')}>イベント設定</button>
    <button class:active={tab === 'tables'} onclick={() => (tab = 'tables')}>テーブル</button>
    <button class:active={tab === 'guests'} onclick={() => (tab = 'guests')}>招待客</button>
    <button class:active={tab === 'share'} onclick={() => (tab = 'share')}>共有</button>
  </nav>

  {#if tab === 'setup'}
    <SetupScreen {app} />
  {:else if tab === 'event'}
    <EventSettingsScreen {app} />
  {:else if tab === 'tables'}
    <TableList {app} />
  {:else if tab === 'guests'}
    <GuestList {app} />
  {:else if tab === 'share'}
    <ShareExportScreen {app} />
    <ShareImportPreview {app} />
  {/if}
</main>

<style>
  main {
    max-width: 60rem;
    margin: 0 auto;
    padding: 1rem;
    font-family: sans-serif;
  }
  nav {
    display: flex;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  nav button {
    padding: 0.4rem 1rem;
  }
  nav button.active {
    font-weight: bold;
    text-decoration: underline;
  }
</style>
