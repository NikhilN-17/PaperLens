import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { useAuth } from "@/hooks/useAuth";
import { useListDocuments, useDeleteDocument, useProcessDocument, getListDocumentsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Files, FileText, MoreVertical, Trash2, RefreshCw, AlertCircle, File, Image as ImageIcon, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function Documents() {
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();
  const { data: documents, isLoading } = useListDocuments({
    query: { queryKey: getListDocumentsQueryKey(), enabled: isAuthenticated }
  });
  
  const [docToDelete, setDocToDelete] = useState<number | null>(null);
  const deleteDocument = useDeleteDocument();
  const processDocument = useProcessDocument();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleDelete = async () => {
    if (!docToDelete) return;
    try {
      await deleteDocument.mutateAsync({ id: docToDelete });
      toast({ title: "Document deleted", description: "The document has been removed." });
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
    } catch (error: any) {
      toast({ 
        title: "Failed to delete", 
        description: error?.message || "Could not delete document",
        variant: "destructive"
      });
    } finally {
      setDocToDelete(null);
    }
  };

  const handleProcess = async (id: number) => {
    try {
      await processDocument.mutateAsync({ id });
      toast({ title: "Processing started", description: "Document text extraction initiated." });
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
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

  return (
    <Layout>
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Documents</h1>
          <p className="text-muted-foreground mt-1">Manage and process your uploaded question papers</p>
        </div>
        <Link href="/upload">
          <Button className="shadow-md hover-elevate">
            Upload New
          </Button>
        </Link>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[1, 2, 3, 4].map(i => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : documents && documents.length > 0 ? (
        <div className="grid gap-4">
          {documents.map((doc, i) => (
            <Card 
              key={doc.id} 
              className="overflow-hidden border-border/50 shadow-sm hover:border-border transition-colors animate-in fade-in slide-in-from-bottom-4 duration-500 fill-mode-both group"
              style={{ animationDelay: `${i * 50}ms` }}
            >
              <CardContent className="p-0">
                <div className="flex items-center p-4 sm:p-6 cursor-pointer" onClick={() => setLocation(`/documents/${doc.id}`)}>
                  <div className="mr-4 p-3 rounded-lg bg-secondary text-secondary-foreground shrink-0">
                    {doc.fileType.includes('pdf') ? (
                      <FileText className="w-6 h-6 text-blue-500" />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-emerald-500" />
                    )}
                  </div>
                  
                  <div className="flex-1 min-w-0 pr-4">
                    <h3 className="text-lg font-medium truncate group-hover:text-primary transition-colors">
                      {doc.name || doc.fileName}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-1 text-sm text-muted-foreground">
                      <span>{format(new Date(doc.createdAt), 'MMM d, yyyy')}</span>
                      {doc.pageCount ? <span>{doc.pageCount} pages</span> : null}
                      {doc.questionCount !== undefined && doc.questionCount !== null ? (
                        <span>{doc.questionCount} questions</span>
                      ) : null}
                    </div>
                    {doc.errorMessage && (
                      <p className="text-xs text-destructive mt-2 flex items-center">
                        <AlertCircle className="w-3 h-3 mr-1" />
                        {doc.errorMessage}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="hidden sm:block">
                      {getStatusBadge(doc.status)}
                    </div>
                    
                    <div onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setLocation(`/documents/${doc.id}`)}>
                            <File className="mr-2 h-4 w-4" /> View Details
                          </DropdownMenuItem>
                          {(doc.status === 'pending' || doc.status === 'failed') && (
                            <DropdownMenuItem onClick={() => handleProcess(doc.id)}>
                              <RefreshCw className="mr-2 h-4 w-4" /> Process Again
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDocToDelete(doc.id)}>
                            <Trash2 className="mr-2 h-4 w-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <ChevronRight className="w-5 h-5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hidden sm:block" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="border-dashed border-2 bg-transparent shadow-none">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="p-4 bg-secondary rounded-full mb-4">
              <Files className="w-8 h-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-medium">No documents yet</h3>
            <p className="text-muted-foreground mt-2 max-w-sm">
              Upload your first question paper or document to start analyzing questions.
            </p>
            <Link href="/upload">
              <Button className="mt-6">Upload Document</Button>
            </Link>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={!!docToDelete} onOpenChange={(open) => !open && setDocToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the document
              and all extracted questions from our servers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}