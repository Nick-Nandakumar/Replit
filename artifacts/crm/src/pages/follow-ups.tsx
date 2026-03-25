import { Layout } from "@/components/layout";
import { useLocation } from "wouter";
import { useEffect } from "react";

export default function FollowUps() {
  const [, setLocation] = useLocation();

  // Redirect to dashboard as follow-ups are consolidated there in the new schema
  useEffect(() => {
    setLocation("/");
  }, [setLocation]);

  return (
    <Layout>
      <div className="p-8 text-center text-muted-foreground animate-pulse">
        Redirecting to Dashboard...
      </div>
    </Layout>
  );
}
