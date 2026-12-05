import { Footer, NickModal, Sidebar, Snow, Toasts, TopBar, UpdateModal } from "./components/common";
import { Home } from "./pages/Home";
import { Servers } from "./pages/Servers";
import { SettingsPage } from "./pages/Settings";
import { useStore } from "./store";

// 2.0: menu vlevo, obsah vpravo, tmava lista dole (rozlozeni 1:1 podle navrhu)
export function App() {
  const { page, winter, settings, playing } = useStore();
  return (
    <div className={`app ${winter ? "winter" : ""}`}>
      <Sidebar />
      <section className="content">
        <div className="bg" />
        {winter && settings?.snow_effect !== false && !playing && <Snow />}
        <TopBar />
        <main>
          {page === "home" && <Home />}
          {page === "servers" && <Servers />}
          {page === "settings" && <SettingsPage />}
        </main>
      </section>
      <Footer />
      <NickModal />
      <UpdateModal />
      <Toasts />
    </div>
  );
}
