import { useParams, Link } from "wouter";
import { Layout } from "@/components/layout";
import { useGetDocument, getGetDocumentQueryKey, useProcessDocument } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, RefreshCw, FileText, Image as ImageIcon, Calendar, FileQuestion, LayoutList } from "lucide-react";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";

export default function DocumentDetail() {
  const params = useParams<{ id: string }>();
  const documentId = parseInt(params.id || "0", 10);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: doc, isLoading } = useGetDocument(documentId, {
    query: {
      enabled: !!documentId,
      queryKey: getGetDocumentQueryKey(documentId),
      refetchInterval: (query) => {
        // Refetch often if still processing
        const currentData = query.state.data as any;
        if (currentData && (currentData.status === 'pending' || currentData.status === 'processing')) {
          return 3000; // Refetch every 3 seconds
        }
        return false;
      }
    }
  });

  const processDocument = useProcessDocument();

  const handleProcess = async () => {
    try {
      await processDocument.mutateAsync({ id: documentId });
      toast({ title: "Processing started", description: "Text extraction initiated." });
      queryClient.invalidateQueries({ queryKey: getGetDocumentQueryKey(documentId) });
    } catch (error: any) {
      toast({ 
        title: "Processing failed", 
        description: error?.message || "Could not start processing",
        variant: "destructive"
      });
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'completed':
        return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20">Completed</Badge>;
      case 'processing':
        return <Badge variant="outline" className="bg-blue-500/10 text-blue-500 border-blue-500/20 animate-pulse">Processing</Badge>;
      case 'failed':
        return <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20">Failed</Badge>;
      default:
        return <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/20">Pending</Badge>;
    }
  };

  if (isLoading) {
    return (
      <Layout>
        <div className="space-y-6">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-32 w-full" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Skeleton className="h-64 w-full md:col-span-1" />
            <Skeleton className="h-[400px] w-full md:col-span-2" />
          </div>
        </div>
      </Layout>
    );
  }

  if (!doc) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <FileText className="w-12 h-12 text-muted-foreground mb-4" />
          <h2 className="text-2xl font-semibold">Document Not Found</h2>
          <p className="text-muted-foreground mt-2">The document you are looking for does not exist or has been deleted.</p>
          <Link href="/documents">
            <Button className="mt-6">Return to Documents</Button>
          </Link>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mb-6">
        <Link href="/documents">
          <Button variant="ghost" className="pl-0 hover:bg-transparent text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Documents
          </Button>
        </Link>
      </div>

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
            {doc.name || doc.fileName}
            {getStatusBadge(doc.status)}
          </h1>
          <p className="text-muted-foreground mt-1 break-all">{doc.fileName}</p>
        </div>
        {(doc.status === 'pending' || doc.status === 'failed') && (
          <Button onClick={handleProcess} disabled={processDocument.isPending}>
            {processDocument.isPending ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
            {doc.status === 'failed' ? 'Retry Processing' : 'Start Processing'}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6 lg:col-span-1">
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg">Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 text-sm">
                <div className="p-2 bg-secondary rounded-md shrink-0">
                  {doc.fileType.includes('pdf') ? <FileText className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                </div>
                <div>
                  <p className="font-medium">File Type</p>
                  <p className="text-muted-foreground">{doc.fileType}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <div className="p-2 bg-secondary rounded-md shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-medium">Uploaded On</p>
                  <p className="text-muted-foreground">{format(new Date(doc.createdAt), 'PPpp')}</p>
                </div>
              </div>
              {doc.pageCount && (
                <div className="flex items-center gap-3 text-sm">
                  <div className="p-2 bg-secondary rounded-md shrink-0">
                    <LayoutList className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-medium">Pages</p>
                    <p className="text-muted-foreground">{doc.pageCount}</p>
                  </div>
                </div>
              )}
              {doc.questionCount !== undefined && doc.questionCount !== null && (
                <div className="flex items-center gap-3 text-sm">
                  <div className="p-2 bg-secondary rounded-md shrink-0">
                    <FileQuestion className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-medium">Questions Extracted</p>
                    <p className="text-muted-foreground">{doc.questionCount}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {doc.errorMessage && (
            <Card className="border-destructive/20 bg-destructive/5 shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg text-destructive">Processing Error</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm">{doc.errorMessage}</p>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="lg:col-span-2">
          <Card className="border-border/50 shadow-sm h-full">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Extracted Questions</CardTitle>
                <CardDescription>Questions identified in this document</CardDescription>
              </div>
              <Badge variant="secondary">{doc.questions?.length || 0} Total</Badge>
            </CardHeader>
            <CardContent>
              {doc.status === 'processing' ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <RefreshCw className="w-8 h-8 text-primary animate-spin mb-4" />
                  <h3 className="text-lg font-medium">Extracting Questions</h3>
                  <p className="text-muted-foreground mt-2 max-w-sm">
                    Our AI is analyzing the document to identify and extract individual questions. This may take a minute or two.
                  </p>
                </div>
              ) : doc.questions && doc.questions.length > 0 ? (
                <div className="space-y-4">
                  {doc.questions.map((q, i) => (
                    <div key={q.id} className="p-4 rounded-lg border bg-card/50 text-card-foreground">
                      <div className="flex justify-between items-start mb-2">
                        <Badge variant="outline" className="text-xs bg-background">
                          {q.questionNumber ? `Q${q.questionNumber}` : `Item ${i + 1}`}
                        </Badge>
                        <div className="flex gap-2">
                          {q.pageNumber && <Badge variant="secondary" className="text-xs text-muted-foreground">Page {q.pageNumber}</Badge>}
                          {q.marks && <Badge variant="secondary" className="text-xs text-muted-foreground">{q.marks} marks</Badge>}
                        </div>
                      </div>
                      <p className="text-sm whitespace-pre-wrap leading-relaxed">{q.text}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center border-2 border-dashed rounded-lg bg-background/50">
                  <FileQuestion className="w-8 h-8 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-medium">No questions found</h3>
                  <p className="text-muted-foreground mt-2 max-w-sm">
                    {doc.status === 'completed' 
                      ? "We couldn't identify any standard question formats in this document." 
                      : "Document needs to be processed to extract questions."}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
}
