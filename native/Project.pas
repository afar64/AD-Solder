{ Discover PCB projects through the active workspace, without compiling or
  changing project options. Never choose an unrelated board implicitly. }
Function ProjectFor(Path : String) : IProject;
Var
    Ws : IWorkspace;
    Pr, SelectedProject : IProject;
    D : IDocument;
    I, J, Num : Integer;
Begin
    Result := Nil;
    Ws := GetWorkspace;
    If Ws = Nil Then Exit;
    Pr := Ws.DM_FocusedProject;
    If Path = '' Then
    Begin
        If Pr <> Nil Then
            If UpperCase(ExtractFileExt(Pr.DM_ProjectFullPath)) = '.PRJPCB' Then
            Begin
                Result := Pr;
                Exit;
            End;
    End;
    Num := 0;
    For I := 0 To Ws.DM_ProjectCount - 1 Do
    Begin
        Pr := Ws.DM_Projects(I);
        If UpperCase(ExtractFileExt(Pr.DM_ProjectFullPath)) = '.PRJPCB' Then
        Begin
            If Path = '' Then
            Begin
                SelectedProject := Pr;
                Inc(Num);
            End
            Else
                For J := 0 To Pr.DM_LogicalDocumentCount - 1 Do
                Begin
                    D := Pr.DM_LogicalDocuments(J);
                    If UpperCase(D.DM_FullPath) = UpperCase(Path) Then
                    Begin
                        Result := Pr;
                        Exit;
                    End;
                End;
        End;
    End;
    If Num = 1 Then Result := SelectedProject;
End;

Function SourceSheet(N : Integer) : String;
Var
    P, Q : String;
    I, Matched : Integer;
Begin
    Result := '';
    If (N < 0) Or (N >= RefList.Count) Then Exit;
    P := UpperCase(Paths.Strings[N]);
    If P <> '' Then
    Begin
        Matched := 0;
        For I := 0 To Sheets.Count - 1 Do
        Begin
            Q := UpperCase(ChangeFileExt(ExtractFileName(Sheets.Strings[I]),''));
            If (P = Q) Or (P = Q + '.SCHDOC') Or
                (ExtractFileName(P) = Q) Or (ExtractFileName(P) = Q + '.SCHDOC') Then
            Begin
                Inc(Matched);
                Result := Sheets.Strings[I];
            End;
        End;
        If Matched > 1 Then Result := '';
    End;
    If (Result = '') And (Sheets.Count = 1) Then Result := Sheets.Strings[0];
End;

Function PreferredSheet : String;
Var
    I, J, Most, Hits : Integer;
    Counts : TStringList;
    P : String;
Begin
    Result := '';
    If Sheets.Count = 0 Then Exit;
    Most := 0;
    Counts := TStringList.Create;
    Try
        For I := 0 To Sheets.Count-1 Do Counts.Add('0');
        For I := 0 To RefList.Count-1 Do
        Begin
            P := SourceSheet(I);
            J := Sheets.IndexOf(P);
            If J >= 0 Then
            Begin
                Hits := StrToInt(Counts.Strings[J])+1;
                Counts.Strings[J] := IntToStr(Hits);
                If Hits > Most Then
                Begin
                    Most := Hits;
                    Result := P;
                End;
            End;
        End;
    Finally
        Counts.Free;
    End;
End;

Function ShowPCB : Boolean;
Var
    Doc : IServerDocument;
Begin
    Result := False;
    If BoardFile = '' Then Exit;
    If IsBoardActive Then
    Begin
        Result := True;
        Exit;
    End;
    If Not FileExists(BoardFile) Then Exit;
    Doc := Client.OpenDocument('PCB',BoardFile);
    If Doc = Nil Then Exit;
    Client.ShowDocument(Doc);
    Result := IsBoardActive;
End;

Function ShowSheet(Path : String) : Boolean;
Var
    Doc : IServerDocument;
Begin
    Result := False;
    If (Path = '') Or (Sheets.IndexOf(Path) < 0) Then Exit;
    If Not FileExists(Path) Then Exit;
    Doc := Client.OpenDocument('SCH', Path);
    If Doc = Nil Then Exit;
    Client.ShowDocument(Doc);
    Result := SchServer.GetCurrentSchDocument <> Nil;
    If Result Then
    Begin
        Busy := True;
        SolderForm.SheetBox.ItemIndex := Sheets.IndexOf(Path);
        Busy := False;
    End;
End;

Function LeafId(S : String) : String;
Var
    I : Integer;
Begin
    I := Pos('\',S);
    While I > 0 Do
    Begin
        Delete(S,1,I);
        I := Pos('\',S);
    End;
    Result := UpperCase(Trim(S));
End;

Function Linked(N : Integer; Part : ISch_Component) : Boolean;
Var
    Src, Uid : String;
Begin
    Uid := LeafId(SourceIDs.Strings[N]);
    If (Uid <> '') And (Uid <> '?') Then
    Begin
        Result := UpperCase(Part.UniqueId) = Uid;
        Exit;
    End;
    Src := SourceRefs.Strings[N];
    If Src = '' Then Src := RefList.Strings[N];
    Result := UpperCase(Part.Designator.Text) = UpperCase(Src);
End;

Function FocusSheet(ZoomIt : Boolean) : Integer;
Var
    Sheet : ISch_Document;
    It : ISch_Iterator;
    Part : ISch_Component;
    I, J, N : Integer;
    Path, P : String;
    Matches : Boolean;
Begin
    Result := 0;
    If (Sheets.Count = 0) Or (ActiveRows.Count = 0) Then Exit;
    J := TargetPart;
    If J < 0 Then J := 0;
    Path := SourceSheet(StrToInt(ActiveRows.Strings[J]));
    If Path = '' Then
    Begin
        If SolderForm.SheetBox.ItemIndex >= 0 Then
            Path := Sheets.Strings[SolderForm.SheetBox.ItemIndex];
    End;
    If Not ShowSheet(Path) Then Exit;
    Sheet := SchServer.GetCurrentSchDocument;
    If Sheet = Nil Then Exit;
    It := Sheet.SchIterator_Create;
    It.AddFilter_ObjectSet(MkSet(eSchComponent));
    Try
        Part := It.FirstSchObject;
        While Part <> Nil Do
        Begin
            Matches := False;
            For I := 0 To ActiveRows.Count-1 Do
                If (TargetPart < 0) Or (I = TargetPart) Then
                Begin
                    N := StrToInt(ActiveRows.Strings[I]);
                    P := SourceSheet(N);
                    If ((P = '') Or (P = Path)) And Linked(N,Part) Then
                    Begin
                        Matches := True;
                        Break;
                    End;
                End;
            If Matches Then Inc(Result);
            If Part.Selection <> Matches Then Part.Selection := Matches;
            Part := It.NextSchObject;
        End;
    Finally
        Sheet.SchIterator_Destroy(It);
    End;
    If (Result > 0) And ZoomIt Then
        Client.SendMessage('Sch:Zoom','Object=Selected',15,Client.CurrentView)
    Else
        Sheet.GraphicallyInvalidate;
End;

Procedure SetupProject;
Var
    Pr : IProject;
    D : IDocument;
    I : Integer;
    Path : String;
Begin
    Busy := True;
    Sheets.Clear;
    SolderForm.SheetBox.Items.Clear;
    ProjectFile := '';
    Pr := ProjectFor(BoardFile);
    If Pr <> Nil Then
    Begin
        ProjectFile := Pr.DM_ProjectFullPath;
        For I := 0 To Pr.DM_LogicalDocumentCount-1 Do
        Begin
            D := Pr.DM_LogicalDocuments(I);
            If D.DM_DocumentKind = 'SCH' Then
            Begin
                Sheets.Add(D.DM_FullPath);
                SolderForm.SheetBox.Items.Add(ExtractFileName(D.DM_FullPath));
            End;
        End;
    End;
    Path := PreferredSheet;
    SolderForm.SheetBox.ItemIndex := Sheets.IndexOf(Path);
    SolderForm.SheetBox.Enabled := Sheets.Count > 0;
    SolderForm.LinkBox.Enabled := Sheets.Count > 0;
    SolderForm.LinkBox.Checked := Sheets.Count > 0;
    SolderForm.ProbeSch.Enabled := Sheets.Count > 0;
    If ProjectFile <> '' Then
        SolderForm.ProjectLabel.Caption := ExtractFileName(ProjectFile) + '  /  ' +
            IntToStr(Sheets.Count) + L(' 张原理图')
    Else SolderForm.ProjectLabel.Caption := L('独立 PCB · 打开所属 PrjPcb 后重新读取可联动原理图');
    Busy := False;
End;

Function ProjectBoard : IPCB_Board;
Var
    Pr : IProject;
    D : IDocument;
    B : IPCB_Board;
    Doc : IServerDocument;
    I, Count : Integer;
    P : String;
Begin
    Result := Nil;
    B := Nil;
    If PCBServer <> Nil Then B := PCBServer.GetCurrentPCBBoard;
    If B <> Nil Then
    Begin
        Result := B;
        Exit;
    End;
    Pr := ProjectFor('');
    If Pr = Nil Then Exit;
    Count := 0;
    For I := 0 To Pr.DM_LogicalDocumentCount-1 Do
    Begin
        D := Pr.DM_LogicalDocuments(I);
        If D.DM_DocumentKind = 'PCB' Then
        Begin
            Inc(Count);
            P := D.DM_FullPath;
        End;
    End;
    If Count <> 1 Then Exit;
    If Not FileExists(P) Then Exit;
    Doc := Client.OpenDocument('PCB',P);
    If Doc = Nil Then Exit;
    Client.ShowDocument(Doc);
    B := Nil;
    If PCBServer <> Nil Then B := PCBServer.GetCurrentPCBBoard;
    If B <> Nil Then
        If UpperCase(B.FileName) = UpperCase(P) Then Result := B;
End;
