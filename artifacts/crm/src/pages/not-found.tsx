import { Layout } from "@/components/layout";
import { Card, Button } from "@/components/ui";
import { Link } from "wouter";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <Layout>
      <div className="flex items-center justify-center min-h-[70vh]">
        <Card className="max-w-md w-full p-12 text-center flex flex-col items-center">
          <AlertCircle className="w-16 h-16 text-muted-foreground mb-6" />
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Page Not Found</h1>
          <p className="text-muted-foreground mb-8">
            The page you're looking for doesn't exist or has been moved.
          </p>
          <Link href="/">
            <Button>Return to Dashboard</Button>
          </Link>
        </Card>
      </div>
    </Layout>
  );
}
