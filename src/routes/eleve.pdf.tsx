import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropZone, PageHeader, Panel } from "@/components/qa/kit";
import { useI18n } from "@/lib/i18n/i18n-context";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/eleve/pdf")({
  head: () => seo("Study from PDF", "Upload a course PDF to prepare practice questions."),
  component: ReviserPdf,
});

function ReviserPdf() {
  const { dict, format } = useI18n();
  const [file, setFile] = useState<string | null>(null);
  return (
    <>
      <PageHeader title={dict.pdf.title} subtitle={dict.pdf.subtitle} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <DropZone
          title={dict.pdf.dropTitle}
          hint={dict.pdf.dropHint}
          accept=".pdf"
          fileName={file}
          onFile={setFile}
        />
        <Panel title={dict.pdf.serviceTitle} className="h-fit">
          <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0 text-primary-text" strokeWidth={1.75} />
            <p>{dict.pdf.serviceDesc}</p>
          </div>
          {file ? (
            <p className="mt-3 text-sm font-medium break-all">
              {format(dict.pdf.selectedFile, { name: file })}
            </p>
          ) : null}
          <Button asChild variant="outline" className="mt-4 w-full">
            <Link to="/eleve/quiz">{dict.pdf.viewRevisions}</Link>
          </Button>
        </Panel>
      </div>
    </>
  );
}
