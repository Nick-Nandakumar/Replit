import { useEffect } from "react";
import { useLocation } from "wouter";

export default function ProspectNew() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation("/prospects");
  }, []);
  return null;
}
