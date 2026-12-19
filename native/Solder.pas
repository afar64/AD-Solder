{ AD 24.5 DelphiScript. Build with scripts/native.mjs for locale-neutral forms.
  No PCB objects are created, moved or saved. Only live selection and camera
  are changed. Never retain IPCB object handles across user interactions. }
Var
    ProjectFile : String;
    Changes, ChangeSet, VariantIds, BaseValues, BaseDefaults : TStringList;
    SelectedVariant : Integer;
    SourceRefs, SourceIDs, Paths, Sheets : TStringList;
    BoardFile, LastPicked, UndoState : String;
    RefList, ValuesList, Footprints, Sources, Sides, Angles, Kinds : TStringList;
    KeysList, DefaultsList, States, GroupKeys, Members, ActiveRows : TStringList;
    Busy, Ready, HasUndo : Boolean;
    TargetRow, TargetPart : Integer;

Function L(N : Integer) : String;
Begin
    Result := SolderForm.Words.Items.Strings[N];
End;

Function InSetText(const Item, Choices : String) : Boolean;
Begin
    Result := (Item <> '') And (Pos('|' + Item + '|', '|' + Choices + '|') > 0);
End;

Function PartKind(RefText, Detail : String) : Integer;
Var
    K, N : Integer;
    Prefix : String;
Begin
    K := 1;
    While K <= Length(RefText) Do
    Begin
        N := Ord(RefText[K]);
        If (N < 65) Or (N > 90) Then Break;
        Inc(K);
    End;
    Prefix := Copy(RefText,1,K-1);
    Result := 15;
    If InSetText(Prefix,'R|RN|RP|RS|RT|RV|VR|NTC|PTC') Then Result := 1
    Else If InSetText(Prefix,'C|CP|CE|EC|CA|TC') Then Result := 2
    Else If InSetText(Prefix,'U|IC|CPU|MCU|FPGA|REG') Then Result := 3
    Else If InSetText(Prefix,'J|P|JP|CN|CON|USB|XS|XP|HDR|FPC|SCKT') Then Result := 4
    Else If InSetText(Prefix,'L|FB|FL|BEAD') Then Result := 5
    Else If InSetText(Prefix,'LED|LD|DS|HL|RGB') Then Result := 6
    Else If InSetText(Prefix,'D|TVS|ESD|ZD|Z|CR|VD|BR') Then
    Begin
        If Pos('LED',UpperCase(Detail)) > 0 Then Result := 6 Else Result := 7;
    End
    Else If InSetText(Prefix,'Q|VT|MOS|TR') Then Result := 8
    Else If InSetText(Prefix,'Y|X|XTAL|OSC|XT') Then Result := 9
    Else If InSetText(Prefix,'SW|S|KEY|BTN') Then Result := 10
    Else If InSetText(Prefix,'F|FU') Then Result := 11
    Else If InSetText(Prefix,'K|RY') Then Result := 12
    Else If InSetText(Prefix,'TP|TEST') Then Result := 13
    Else If InSetText(Prefix,'FID|MH|H|MARK|MOUNT') Then Result := 14;
End;

Function IsBoardActive : Boolean;
Var
    B : IPCB_Board;
Begin
    Result := False;
    B := Nil;
    If PCBServer <> Nil Then B := PCBServer.GetCurrentPCBBoard;
    If B = Nil Then Exit;
    Result := (RefList.Count > 0) And (UpperCase(B.FileName) = UpperCase(BoardFile));
End;

{ PROJECT_API }

Function CheckBoard : Boolean;
Begin
    Result := IsBoardActive;
    If (Not Result) And (Sheets.Count > 0) Then Result := ShowPCB;
    If Not Result Then SolderForm.HintLabel.Caption := L('请切回原 PCB，或点击重新读取以更换板卡');
End;

Function NewIterator(B : IPCB_Board) : IPCB_BoardIterator;
Var
    It : IPCB_BoardIterator;
Begin
    It := B.BoardIterator_Create;
    It.AddFilter_ObjectSet(MkSet(eComponentObject));
    It.AddFilter_LayerSet(AllLayers);
    It.AddFilter_Method(eProcessAll);
    Result := It;
End;

Procedure InitLists;
Begin
    Changes := TStringList.Create;
    ChangeSet := TStringList.Create;
    VariantIds := TStringList.Create;
    BaseValues := TStringList.Create;
    BaseDefaults := TStringList.Create;
    SourceRefs := TStringList.Create;
    SourceIDs := TStringList.Create;
    Paths := TStringList.Create;
    Sheets := TStringList.Create;
    RefList := TStringList.Create;
    ValuesList := TStringList.Create;
    Footprints := TStringList.Create;
    Sources := TStringList.Create;
    Sides := TStringList.Create;
    Angles := TStringList.Create;
    Kinds := TStringList.Create;
    KeysList := TStringList.Create;
    DefaultsList := TStringList.Create;
    States := TStringList.Create;
    GroupKeys := TStringList.Create;
    Members := TStringList.Create;
    ActiveRows := TStringList.Create;
End;

Procedure ClearLists;
Begin
    Changes.Clear;
    ChangeSet.Clear;
    VariantIds.Clear;
    BaseValues.Clear;
    BaseDefaults.Clear;
    SourceRefs.Clear;
    SourceIDs.Clear;
    Paths.Clear;
    Sheets.Clear;
    RefList.Clear;
    ValuesList.Clear;
    Footprints.Clear;
    Sources.Clear;
    Sides.Clear;
    Angles.Clear;
    Kinds.Clear;
    KeysList.Clear;
    DefaultsList.Clear;
    States.Clear;
    GroupKeys.Clear;
    Members.Clear;
    ActiveRows.Clear;
End;

Procedure ReleaseLists;
Begin
    Changes.Free;
    ChangeSet.Free;
    VariantIds.Free;
    BaseValues.Free;
    BaseDefaults.Free;
    SourceRefs.Free;
    SourceIDs.Free;
    Paths.Free;
    Sheets.Free;
    RefList.Free;
    ValuesList.Free;
    Footprints.Free;
    Sources.Free;
    Sides.Free;
    Angles.Free;
    Kinds.Free;
    KeysList.Free;
    DefaultsList.Free;
    States.Free;
    GroupKeys.Free;
    Members.Free;
    ActiveRows.Free;
End;

{ VARIANTS }

Function ProgressFile : String;
Begin
    Result := BoardFile + '.solder-progress';
    If SelectedVariant > 0 Then Result := Result + '.' + IntToStr(SelectedVariant);
End;

Function ProgressHeader : String;
Begin
    Result := 'AD-SOLDER/1';
    If SelectedVariant > 0 Then Result := Result + '|' + VariantIds.Strings[SelectedVariant-1];
End;

Procedure LoadProgress;
Var
    Data : TStringList;
    I : Integer;
Begin
    States.Assign(DefaultsList);
    If Not FileExists(ProgressFile) Then Exit;
    Data := TStringList.Create;
    Try
        Data.LoadFromFile(ProgressFile);
        If Data.Count = 0 Then Exit;
        If Data.Strings[0] <> ProgressHeader Then Exit;
        For I := 0 To RefList.Count - 1 Do
        Begin
            If Data.IndexOf('1|' + KeysList.Strings[I]) >= 0 Then States.Strings[I] := '1'
            Else If Data.IndexOf('2|' + KeysList.Strings[I]) >= 0 Then States.Strings[I] := '2'
            Else If Data.IndexOf('0|' + KeysList.Strings[I]) >= 0 Then States.Strings[I] := '0';
        End;
    Finally
        Data.Free;
    End;
End;

Function SaveProgress : Boolean;
Var
    Data : TStringList;
    I : Integer;
Begin
    Result := False;
    If (BoardFile = '') Or (Not FileExists(BoardFile)) Then Exit;
    Data := TStringList.Create;
    Try
        Try
            If FileExists(ProgressFile) Then
            Begin
                Data.LoadFromFile(ProgressFile);
                If Data.Count = 0 Then Exit;
                If Data.Strings[0] <> ProgressHeader Then Exit;
                Data.Clear;
            End;
            Data.Add(ProgressHeader);
            For I := 0 To RefList.Count - 1 Do
                If States.Strings[I] <> DefaultsList.Strings[I] Then
                    Data.Add(States.Strings[I] + '|' + KeysList.Strings[I]);
            Data.SaveToFile(ProgressFile);
            Result := True;
        Except
            Result := False;
        End;
    Finally
        Data.Free;
    End;
End;

Function MatchesQuery(N : Integer; Query : String) : Boolean;
Var
    RefText, Terms, Ch : String;
    I : Integer;
Begin
    Result := True;
    If Query = '' Then Exit;
    RefText := UpperCase(RefList.Strings[N]);
    If RefList.IndexOf(Query) >= 0 Then
    Begin
        Result := RefText = Query;
        Exit;
    End;
    Terms := ' ';
    For I := 1 To Length(Query) Do
    Begin
        Ch := Copy(Query,I,1);
        If (Ch = ',') Or (Ch = ';') Or (Ch = L('，')) Then Ch := ' ';
        Terms := Terms + Ch;
    End;
    If Pos(' ' + RefText + ' ',Terms + ' ') > 0 Then Exit;
    Result := Pos(Query,UpperCase(RefText + ' ' + ValuesList.Strings[N] + ' ' +
        Footprints.Strings[N] + ' ' + Sources.Strings[N])) > 0;
End;

Function Included(N : Integer; Query : String) : Boolean;
Begin
    Result := False;
    If SolderForm.KindBox.ItemIndex > 0 Then
        If Kinds.Strings[N] <> IntToStr(SolderForm.KindBox.ItemIndex) Then Exit;
    If SolderForm.SideBox.ItemIndex > 0 Then
        If Sides.Strings[N] <> IntToStr(SolderForm.SideBox.ItemIndex) Then Exit;
    If SolderForm.StateBox.ItemIndex > 0 Then
        If States.Strings[N] <> IntToStr(SolderForm.StateBox.ItemIndex - 1) Then Exit;
    Result := MatchesQuery(N,Query);
End;

Function GroupKey(N : Integer) : String;
Var
    ValText : String;
Begin
    ValText := ValuesList.Strings[N];
    If (Not SolderForm.MergeBox.Checked) Or (ValText = '') Or
        (Copy(ValText,1,1) = '=') Or (Copy(ValText,1,1) = '.') Then
        Result := 'S|' + RefList.Strings[N]
    Else
        Result := Kinds.Strings[N] + '|' + ValText + '|' + Footprints.Strings[N] +
            '|' + Sources.Strings[N] + '|' + Sides.Strings[N];
    If States.Strings[N] = '2' Then Result := Result + '|DNP';
End;

Procedure SplitRows(List : TStringList; Encoded : String);
Var
    StopAt : Integer;
Begin
    List.Clear;
    While Length(Encoded) > 0 Do
    Begin
        StopAt := Pos(',',Encoded);
        If StopAt < 1 Then Break;
        List.Add(Copy(Encoded,1,StopAt-1));
        Delete(Encoded,1,StopAt);
    End;
End;

Function StateName(N : Integer) : String;
Begin
    Result := SolderForm.StateBox.Items.Strings[1 + StrToInt(States.Strings[N])];
End;

Procedure DrawRows;
Var
    I, J, G, N, Finished, Total, Excluded, GroupDone : Integer;
    Query, K, LabelsText : String;
    Item : TListItem;
    Lines : TStringList;
Begin
    Busy := True;
    TargetRow := -1;
    TargetPart := -1;
    SolderForm.GroupList.Items.BeginUpdate;
    Lines := TStringList.Create;
    Try
        SolderForm.GroupList.Items.Clear;
        SolderForm.PartList.Items.Clear;
        SolderForm.GroupInfo.Caption := L('点选上表高亮同料，点选下表定位单件');
        GroupKeys.Clear;
        Members.Clear;
        ActiveRows.Clear;
        Finished := 0;
        Excluded := 0;
        Query := UpperCase(Trim(SolderForm.FindBox.Text));
        For I := 0 To RefList.Count - 1 Do
        Begin
            If States.Strings[I] = '1' Then Inc(Finished);
            If States.Strings[I] = '2' Then Inc(Excluded);
            If Included(I, Query) Then
            Begin
                K := GroupKey(I);
                G := GroupKeys.IndexOf(K);
                If G < 0 Then
                Begin
                    G := GroupKeys.Add(K);
                    Members.Add('');
                End;
                Members.Strings[G] := Members.Strings[G] + IntToStr(I) + ',';
            End;
        End;
        For I := 0 To Members.Count - 1 Do
        Begin
            SplitRows(Lines,Members.Strings[I]);
            LabelsText := '';
            GroupDone := 0;
            For J := 0 To Lines.Count - 1 Do
            Begin
                N := StrToInt(Lines.Strings[J]);
                If States.Strings[N] = '1' Then Inc(GroupDone);
                If J > 0 Then LabelsText := LabelsText + ', ';
                LabelsText := LabelsText + RefList.Strings[N];
            End;
            Item := SolderForm.GroupList.Items.Add;
            If States.Strings[N] = '2' Then Item.Caption := L('不装')
            Else Item.Caption := IntToStr(GroupDone) + '/' + IntToStr(Lines.Count);
            Item.SubItems.Add(ValuesList.Strings[N]);
            Item.SubItems.Add(Footprints.Strings[N]);
            Item.SubItems.Add(LabelsText);
        End;
        Total := RefList.Count - Excluded;
        SolderForm.Summary.Caption := L('已焊  ') + IntToStr(Finished) + ' / ' + IntToStr(Total) +
            L('      不装  ') + IntToStr(Excluded) + L('      当前分组  ') + IntToStr(Members.Count);
        If Total > 0 Then SolderForm.Meter.Position := Round(100 * Finished / Total)
        Else SolderForm.Meter.Position := 0;
        SolderForm.UndoBtn.Enabled := HasUndo;
        SolderForm.Single.Enabled := False;
        SolderForm.Batch.Enabled := False;
        SolderForm.Omit.Enabled := False;
    Finally
        Lines.Free;
        SolderForm.GroupList.Items.EndUpdate;
        Busy := False;
    End;
End;

Function SourceOf(C : IPCB_Component) : String;
Begin
    Result := '';
    Try
        Result := C.SourceLibReference;
    Except
        Result := '';
    End;
End;

Procedure ReadComponents(B : IPCB_Board);
Var
    It : IPCB_BoardIterator;
    C : IPCB_Component;
    R, V, F, Src, Side, D, Duplicates : String;
Begin
    BoardFile := B.FileName;
    ClearLists;
    HasUndo := False;
    LastPicked := '';
    Duplicates := '';
    It := NewIterator(B);
    Try
        C := It.FirstPCBObject;
        While C <> Nil Do
        Begin
            R := Trim(C.Name.Text);
            If (R = '') Or (RefList.IndexOf(R) >= 0) Then
            Begin
                Duplicates := R + '?';
                Break;
            End;
            V := Trim(C.Comment.Text);
            F := C.Pattern;
            Src := SourceOf(C);
            If V = '' Then V := Src;
            If C.Layer = eBottomLayer Then Side := '2' Else Side := '1';
            D := '0';
            If (C.ComponentKind = 5) Or InSetText(UpperCase(V),'DNP|DNI|NF|NOT FITTED') Or
                InSetText(V,L('不贴|不装|不焊')) Then D := '2';
            SourceRefs.Add(C.SourceDesignator);
            SourceIDs.Add(C.SourceUniqueId);
            Paths.Add(C.SourceHierarchicalPath);
            RefList.Add(R);
            ValuesList.Add(V);
            Sources.Add(Src);
            Footprints.Add(F);
            Sides.Add(Side);
            Angles.Add(IntToStr(Round(C.Rotation)));
            Kinds.Add(IntToStr(PartKind(UpperCase(R),V+' '+Src+' '+F)));
            DefaultsList.Add(D);
            KeysList.Add(R+'|'+Side+'|'+V+'|'+F+'|'+Src);
            C := It.NextPCBObject;
        End;
    Finally
        B.BoardIterator_Destroy(It);
    End;
    SolderForm.BoardTitle.Caption := ExtractFileName(BoardFile) + '   /   ' + IntToStr(RefList.Count) + L(' 件');
    SetupProject;
    ReadVariants;
    If Duplicates <> '' Then
    Begin
        ClearLists;
        SolderForm.HintLabel.Caption := L('位号缺失或重复，已停止定位。请检查 ') + Duplicates;
    End
    Else
    Begin
        SolderForm.HintLabel.Caption := L('进度保存在板卡旁的 .solder-progress 文件');
        If VariantIds.Count > 0 Then SolderForm.HintLabel.Caption := L('本工程有装配变体。请按 BOM 在右上角选定，默认基准板');
        Try
            LoadProgress;
        Except
            States.Assign(DefaultsList);
            SolderForm.HintLabel.Caption := L('进度读取失败，当前显示初始状态');
        End;
    End;
    DrawRows;
End;

Procedure ViewCommand(Cmd, Params : String);
Begin
    If Not CheckBoard Then Exit;
    Client.SendMessage(Cmd,Params,Length(Params),Client.CurrentView);
End;

Procedure ViewMode(ModeNumber : Integer);
Begin
    If ModeNumber = 1 Then ViewCommand('PCB:SwitchTo2D','');
    If (ModeNumber >= 2) And (ModeNumber <= 5) Then ViewCommand('PCB:SwitchTo3D','');
    If ModeNumber = 3 Then ViewCommand('PCB:ResetCamera','To=Top');
    If ModeNumber = 4 Then ViewCommand('PCB:ResetCamera','To=Bottom');
    If ModeNumber = 5 Then ViewCommand('PCB:ResetCamera','To=RotateOrtho');
    If ModeNumber = 6 Then ViewCommand('PCB:Zoom','Action=Selected');
    If ModeNumber = 7 Then ViewCommand('PCB:Zoom','Action=Document|Target=Board');
End;

Procedure Highlight(Zoom : Boolean);
Var
    B : IPCB_Board;
    It : IPCB_BoardIterator;
    C : IPCB_Component;
    SelectedRefs : TStringList;
    I, N, Found, SchCount : Integer;
Begin
    If Not CheckBoard Then Exit;
    B := Nil;
    If PCBServer <> Nil Then B := PCBServer.GetCurrentPCBBoard;
    SelectedRefs := TStringList.Create;
    Busy := True;
    Try
        If TargetRow >= 0 Then
            For I := 0 To ActiveRows.Count - 1 Do
                If (TargetPart < 0) Or (TargetPart = I) Then
                Begin
                    N := StrToInt(ActiveRows.Strings[I]);
                    SelectedRefs.Add(RefList.Strings[N]);
                End;
        Found := 0;
        It := NewIterator(B);
        Try
            C := It.FirstPCBObject;
            While C <> Nil Do
            Begin
                If SelectedRefs.IndexOf(Trim(C.Name.Text)) >= 0 Then
                Begin
                    C.Selected := True;
                    Inc(Found);
                End
                Else If C.Selected Then C.Selected := False;
                C := It.NextPCBObject;
            End;
        Finally
            B.BoardIterator_Destroy(It);
        End;
        LastPicked := '';
        If SelectedRefs.Count = 1 Then LastPicked := SelectedRefs.Strings[0];
        If Found <> SelectedRefs.Count Then
            SolderForm.HintLabel.Caption := L('位号发生变化，请重新读取 PCB');
        ViewCommand('PCB:Zoom','Action=Redraw');
        If Zoom And (Found > 0) Then ViewMode(6);
        If (Found > 0) And SolderForm.LinkBox.Checked And (Sheets.Count > 0) Then
        Begin
            Try
                SchCount := FocusSheet(True);
                If SchCount = 0 Then SolderForm.HintLabel.Caption := L('本页没有匹配的原理图符号，请核对源页和元件 UID')
                Else SolderForm.HintLabel.Caption := L('联动定位   原理图 ') + IntToStr(SchCount) + L(' 个符号   /   PCB ') + IntToStr(Found) + L(' 件');
            Finally
                ShowPCB;
            End;
        End;
    Finally
        Busy := False;
        SelectedRefs.Free;
    End;
End;

Procedure ActivateRow(G, Which : Integer; ProjectToBoard : Boolean);
Var
    N, J, First, Completed : Integer;
    SkipGroup : Boolean;
    Item : TListItem;
Begin
    If (G < 0) Or (G >= Members.Count) Then Exit;
    Busy := True;
    SolderForm.PartList.Items.BeginUpdate;
    Try
        TargetRow := G;
        TargetPart := Which;
        SplitRows(ActiveRows,Members.Strings[G]);
        If ActiveRows.Count = 1 Then TargetPart := 0;
        If TargetPart >= ActiveRows.Count Then TargetPart := -1;
        Item := SolderForm.GroupList.Items.Item[G];
        Item.Selected := True;
        Item.MakeVisible(False);
        First := StrToInt(ActiveRows.Strings[0]);
        SkipGroup := States.Strings[First] = '2';
        SolderForm.GroupInfo.Caption := SolderForm.KindBox.Items.Strings[StrToInt(Kinds.Strings[First])] +
            '   /   ' + ValuesList.Strings[First] + '   /   ' + Footprints.Strings[First];
        SolderForm.PartList.Items.Clear;
        Completed := 0;
        For J := 0 To ActiveRows.Count - 1 Do
        Begin
            N := StrToInt(ActiveRows.Strings[J]);
            If States.Strings[N] = '1' Then Inc(Completed);
            Item := SolderForm.PartList.Items.Add;
            Item.Caption := StateName(N);
            Item.SubItems.Add(RefList.Strings[N]);
            Item.SubItems.Add(SolderForm.SideBox.Items.Strings[StrToInt(Sides.Strings[N])]);
            Item.SubItems.Add(Angles.Strings[N] + L('°'));
            Item.SubItems.Add(Sources.Strings[N]);
            If J = TargetPart Then
            Begin
                Item.Selected := True;
                Item.MakeVisible(False);
            End;
        End;
        SolderForm.Single.Enabled := (TargetPart >= 0) And (Not SkipGroup);
        SolderForm.Batch.Enabled := Not SkipGroup;
        SolderForm.Omit.Enabled := (TargetPart >= 0);
        SolderForm.Single.Caption := L('焊好单件');
        If TargetPart >= 0 Then
        Begin
            N := StrToInt(ActiveRows.Strings[TargetPart]);
            If States.Strings[N] = '1' Then SolderForm.Single.Caption := L('单件待焊');
        End;
        If Completed = ActiveRows.Count Then SolderForm.Batch.Caption := L('全组待焊')
        Else SolderForm.Batch.Caption := L('焊好整组');
        If SkipGroup Then SolderForm.Omit.Caption := L('恢复装配') Else SolderForm.Omit.Caption := L('单件不装');
    Finally
        SolderForm.PartList.Items.EndUpdate;
        Busy := False;
    End;
    If ProjectToBoard Then Highlight(SolderForm.ZoomBox.Checked);
End;

Procedure ResetFilters;
Begin
    Busy := True;
    SolderForm.KindBox.ItemIndex := 0;
    SolderForm.SideBox.ItemIndex := 0;
    SolderForm.StateBox.ItemIndex := 0;
    SolderForm.FindBox.Text := '';
    Busy := False;
End;

Function SelectRef(R : String; ResetIfHidden : Boolean) : Boolean;
Var
    N, I, J, Attempt : Integer;
    Rows : TStringList;
Begin
    Result := False;
    N := RefList.IndexOf(R);
    If N < 0 Then Exit;
    Rows := TStringList.Create;
    Try
        For Attempt := 0 To 1 Do
        Begin
            For I := 0 To Members.Count - 1 Do
            Begin
                If Pos(','+IntToStr(N)+',',','+Members.Strings[I]) > 0 Then
                Begin
                    SplitRows(Rows,Members.Strings[I]);
                    J := Rows.IndexOf(IntToStr(N));
                    ActivateRow(I,J,False);
                    Result := True;
                    Exit;
                End;
            End;
            If (Not ResetIfHidden) Or (Attempt = 1) Then Exit;
            ResetFilters;
            DrawRows;
        End;
    Finally
        Rows.Free;
    End;
End;

Function SelectedOnBoard(B : IPCB_Board) : String;
Var
    It : IPCB_BoardIterator;
    C : IPCB_Component;
Begin
    Result := '';
    If B = Nil Then Exit;
    It := NewIterator(B);
    Try
        C := It.FirstPCBObject;
        While C <> Nil Do
        Begin
            If C.Selected Then
            Begin
                If Result <> '' Then
                Begin
                    Result := '';
                    Break;
                End;
                Result := Trim(C.Name.Text);
            End;
            C := It.NextPCBObject;
        End;
    Finally
        B.BoardIterator_Destroy(It);
    End;
End;

Function SingleSelection : String;
Begin
    Result := '';
    If IsBoardActive Then Result := SelectedOnBoard(PCBServer.GetCurrentPCBBoard);
End;

Procedure SyncBoard(ForceSync : Boolean);
Var
    R : String;
Begin
    If Busy Or (Not Ready) Then Exit;
    If Not IsBoardActive Then Exit;
    R := SingleSelection;
    If ForceSync Or (R <> LastPicked) Then
    Begin
        LastPicked := R;
        If R <> '' Then SelectRef(R,True)
        Else If ForceSync Then SolderForm.HintLabel.Caption := L('请在板上只选一个元件，再点板选');
    End;
End;

Procedure RedrawAfterChange(R : String; OldRow : Integer);
Var
    NewRow : Integer;
Begin
    DrawRows;
    If Not SelectRef(R,False) Then
    Begin
        NewRow := OldRow;
        If NewRow >= Members.Count Then NewRow := Members.Count-1;
        ActivateRow(NewRow,-1,True);
        If Members.Count = 0 Then Highlight(False);
    End;
End;

Procedure CommitProgress(Previous, R : String; OldRow : Integer);
Begin
    If SaveProgress Then
    Begin
        UndoState := Previous;
        HasUndo := True;
        SolderForm.HintLabel.Caption := L('进度已保存，未修改 PCB 文件');
        RedrawAfterChange(R,OldRow);
    End
    Else
    Begin
        States.Text := Previous;
        SolderForm.HintLabel.Caption := L('进度未保存，已回退。请检查板卡目录写权限及同名文件');
    End;
End;

Procedure ChangeState(Mode : Integer);
Var
    Previous, NextState, R : String;
    N, I, J : Integer;
Begin
    If Not CheckBoard Then Exit;
    If TargetRow < 0 Then Exit;
    If (Mode <> 2) And (TargetPart < 0) Then Exit;
    Previous := States.Text;
    J := TargetPart;
    If J < 0 Then J := 0;
    N := StrToInt(ActiveRows.Strings[J]);
    R := RefList.Strings[N];
    If Mode = 3 Then
    Begin
        If States.Strings[N] = '2' Then States.Strings[N] := '0' Else States.Strings[N] := '2';
    End
    Else If Mode = 1 Then
    Begin
        If States.Strings[N] = '2' Then Exit;
        If States.Strings[N] = '0' Then States.Strings[N] := '1' Else States.Strings[N] := '0';
    End
    Else
    Begin
        NextState := '0';
        For I := 0 To ActiveRows.Count-1 Do
            If States.Strings[StrToInt(ActiveRows.Strings[I])] = '0' Then NextState := '1';
        For I := 0 To ActiveRows.Count-1 Do
        Begin
            N := StrToInt(ActiveRows.Strings[I]);
            If States.Strings[N] <> '2' Then States.Strings[N] := NextState;
        End;
    End;
    If Previous <> States.Text Then CommitProgress(Previous,R,TargetRow);
End;

Procedure UndoLast;
Var
    Current : String;
Begin
    If (Not HasUndo) Or (Not CheckBoard) Then Exit;
    Current := States.Text;
    States.Text := UndoState;
    If SaveProgress Then
    Begin
        HasUndo := False;
        RedrawAfterChange(LastPicked,TargetRow);
        SolderForm.HintLabel.Caption := L('已撤销上一次进度变更');
    End
    Else
    Begin
        States.Text := Current;
        SolderForm.HintLabel.Caption := L('无法写入进度，撤销未生效');
    End;
End;

Procedure TSolderForm.FilterChange(Sender : TObject);
Begin
    If Busy Or (Not Ready) Then Exit;
    DrawRows;
    If (Members.Count = 1) Or (SolderForm.FindBox.Text <> '') Then
        ActivateRow(0,-1,True);
    If Members.Count = 0 Then Highlight(False);
End;

Procedure TSolderForm.ClearClick(Sender : TObject);
Begin
    ResetFilters;
    DrawRows;
    Highlight(False);
End;

Procedure PickGroup;
Var
    Item : TListItem;
Begin
    If Busy Or (Not Ready) Then Exit;
    Item := SolderForm.GroupList.Selected;
    If Item <> Nil Then ActivateRow(Item.Index,-1,True);
End;

Procedure TSolderForm.GroupClick(Sender : TObject);
Begin
    PickGroup;
End;

Procedure TSolderForm.GroupDblClick(Sender : TObject);
Begin
    If TargetRow >= 0 Then Highlight(True);
End;

Procedure PickPart;
Var
    Item : TListItem;
Begin
    If Busy Or (Not Ready) Then Exit;
    Item := SolderForm.PartList.Selected;
    If Item <> Nil Then
    Begin
        TargetPart := Item.Index;
        SolderForm.Single.Enabled := States.Strings[StrToInt(ActiveRows.Strings[TargetPart])] <> '2';
        SolderForm.Omit.Enabled := True;
        If States.Strings[StrToInt(ActiveRows.Strings[TargetPart])] = '1' Then
            SolderForm.Single.Caption := L('单件待焊') Else SolderForm.Single.Caption := L('焊好单件');
        Highlight(SolderForm.ZoomBox.Checked);
    End;
End;

Procedure TSolderForm.PartClick(Sender : TObject);
Begin
    PickPart;
End;

Procedure TSolderForm.PartDblClick(Sender : TObject);
Begin
    ChangeState(1);
End;

Procedure TSolderForm.GroupKeyUp(Sender : TObject; Var Key : Word; Shift : TShiftState);
Begin
    If (Key = 38) Or (Key = 40) Then PickGroup;
    If Key = 32 Then ChangeState(2);
End;

Procedure TSolderForm.PartKeyUp(Sender : TObject; Var Key : Word; Shift : TShiftState);
Begin
    If (Key = 38) Or (Key = 40) Then PickPart;
    If Key = 32 Then ChangeState(1);
End;

Procedure TSolderForm.ViewClick(Sender : TObject);
Begin
    ViewMode(Sender.Tag);
End;

Procedure TSolderForm.FromPCBClick(Sender : TObject);
Begin
    If CheckBoard Then
    Begin
        SyncBoard(True);
        If SingleSelection <> '' Then Highlight(False);
    End;
End;

Procedure TSolderForm.PrevClick(Sender : TObject);
Begin
    If Members.Count = 0 Then Exit;
    If TargetRow <= 0 Then ActivateRow(Members.Count-1,-1,True)
    Else ActivateRow(TargetRow-1,-1,True);
End;

Procedure TSolderForm.NextClick(Sender : TObject);
Begin
    If Members.Count = 0 Then Exit;
    ActivateRow((TargetRow+1) Mod Members.Count,-1,True);
End;

Procedure TSolderForm.SingleClick(Sender : TObject);
Begin
    ChangeState(1);
End;

Procedure TSolderForm.BatchClick(Sender : TObject);
Begin
    ChangeState(2);
End;

Procedure TSolderForm.OmitClick(Sender : TObject);
Begin
    ChangeState(3);
End;

Procedure TSolderForm.UndoClick(Sender : TObject);
Begin
    UndoLast;
End;

Procedure TSolderForm.UnselectClick(Sender : TObject);
Begin
    DrawRows;
    Highlight(False);
End;

Procedure TSolderForm.ReloadClick(Sender : TObject);
Var
    B : IPCB_Board;
Begin
    B := ProjectBoard;
    If B = Nil Then
    Begin
        SolderForm.HintLabel.Caption := L('请先激活一个 PCB 文档');
        Exit;
    End;
    ResetFilters;
    ReadComponents(B);
End;

{ PROJECT_EVENTS }

Procedure TSolderForm.FormClose(Sender : TObject; Var Action : TCloseAction);
Begin
    If Ready Then ReleaseLists;
    Ready := False;
End;

Procedure RunSolder;
Begin
    RunWorkbench;
End;
