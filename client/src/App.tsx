import { useAuth } from "@/_core/hooks/useAuth";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { useEffect, useMemo, useState } from "react";
import { Route, Switch, Redirect, useLocation } from "wouter";
import BottomNav from "./components/BottomNav";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import EmailAuth from "./pages/EmailAuth";
import Log from "./pages/Log";
import ForgotPassword from "./pages/ForgotPassword";
import Home from "./pages/Home";
import TriggerMeals from "./pages/TriggerMeals";
import DoseLog from "./pages/DoseLog";
import Insights from "./pages/Insights";
import Onboarding from "./pages/Onboarding";
import Billing from "@/pages/Billing";
import Profile from "./pages/Profile";
import Reintro from "./pages/Reintro";
import Progress from "./pages/Progress";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import Terms from "./pages/Terms";
import TermsGate from "./components/TermsGate";
import InviteRedeemer from "./components/InviteRedeemer";
import Refunds from "./pages/Refunds";
import Disclaimer from "./pages/Disclaimer";
import HealthDataPrivacy from "./pages/HealthDataPrivacy";
import ResetPassword from "./pages/ResetPassword";

const AUTH_ROUTE = "/auth";
const PROTECTED_PATHS = new Set(["/", "/log", "/insights", "/reintro", "/progress", "/profile", "/billing"]);
const PUBLIC_INFO_PATHS = new Set(["/privacy", "/terms", "/refunds", "/disclaimer", "/health-data-privacy"]);

function buildAuthPath(pathname: string) {
  return pathname && pathname !== "/"
    ? `${AUTH_ROUTE}?next=${encodeURIComponent(pathname)}`
    : AUTH_ROUTE;
}

function Router() {
  const { user, isAuthenticated, loading } = useAuth();
  const [location, setLocation] = useLocation();
  const isProtectedPath = useMemo(() => PROTECTED_PATHS.has(location), [location]);
  const authSearchParams =
    typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const isAuthActionRoute =
    authSearchParams.get("mode") === "reset" || authSearchParams.has("verify");
  const isAuthPage = location === AUTH_ROUTE || location === "/forgot-password" || location === "/reset-password";
  const isPublicInfoPage = PUBLIC_INFO_PATHS.has(location);
  const showBottomNav = !isAuthPage && !isPublicInfoPage;

  useEffect(() => {
    if (loading) return;

    if (!isAuthenticated && isProtectedPath) {
      setLocation(buildAuthPath(location));
      return;
    }

    if (
      !isAuthenticated ||
      location !== AUTH_ROUTE ||
      isAuthActionRoute ||
      typeof window === "undefined"
    ) {
      return;
    }

    const next = new URLSearchParams(window.location.search).get("next");
    setLocation(next || "/");
  }, [isAuthenticated, isAuthActionRoute, isProtectedPath, loading, location, setLocation]);

  if (loading && isProtectedPath) {
    return null;
  }

  if (!isAuthenticated && isProtectedPath) {
    return null;
  }

  if (isAuthenticated && location === AUTH_ROUTE && !isAuthActionRoute) {
    return null;
  }

  // Anyone signed in who has not confirmed 18+ and the Terms must do so first (the legal pages stay readable).
  if (isAuthenticated && user && user.termsAccepted === false && !isPublicInfoPage) {
    return <TermsGate />;
  }

  return (
    <>
      {isAuthenticated && user?.termsAccepted ? <InviteRedeemer /> : null}
      <Switch>
        <Route path={AUTH_ROUTE} component={EmailAuth} />
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/reset-password" component={ResetPassword} />
        <Route path="/" component={Home} />
        <Route path="/log" component={Log} />
        <Route path="/food">{() => <Redirect to="/log" />}</Route>
        <Route path="/symptoms">{() => <Redirect to="/log" />}</Route>
        <Route path="/insights" component={Insights} />
        <Route path="/insights/meals" component={TriggerMeals} />
        <Route path="/reintro" component={Reintro} />
        <Route path="/progress" component={Progress} />
        <Route path="/progress/doses" component={DoseLog} />
        <Route path="/profile" component={Profile} />
        <Route path="/billing" component={Billing} />
        <Route path="/privacy" component={PrivacyPolicy} />
        <Route path="/terms" component={Terms} />
        <Route path="/refunds" component={Refunds} />
        <Route path="/disclaimer" component={Disclaimer} />
        <Route path="/health-data-privacy" component={HealthDataPrivacy} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
      {showBottomNav ? <BottomNav /> : null}
    </>
  );
}

function App() {
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [location] = useLocation();
  const isAuthFlow = location === AUTH_ROUTE || location === "/forgot-password" || location === "/reset-password";
  const isPublicInfoFlow = PUBLIC_INFO_PATHS.has(location);

  useEffect(() => {
    const hasOnboarded = localStorage.getItem("gutsync_onboarded");
    if (!hasOnboarded) {
      setShowOnboarding(true);
    }
    setLoaded(true);
  }, []);

  const handleOnboardingComplete = () => {
    localStorage.setItem("gutsync_onboarded", "true");
    setShowOnboarding(false);
  };

  if (!loaded) return null;

  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster
            position="top-center"
            toastOptions={{
              style: {
                background: "oklch(0.99 0.003 80)",
                border: "1px solid oklch(0.9 0.01 80)",
                color: "oklch(0.25 0.01 60)",
                fontFamily: "'Plus Jakarta Sans', sans-serif",
              },
            }}
          />
          {showOnboarding && !isAuthFlow && !isPublicInfoFlow ? (
            <Onboarding onComplete={handleOnboardingComplete} />
          ) : (
            <div className="min-h-screen bg-background pb-24">
              <Router />
            </div>
          )}
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
