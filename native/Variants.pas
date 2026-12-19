{ Saved AD variants only. Never change the project's active variant.
  Names and file IDs are never interpolated into paths. }
Function ParamField(Row, Key : String) : String;
Var
    K, Last : Integer;
    Term : String;
Begin
    Result := '';
    Term := '|' + UpperCase(Key) + '=';
    Row := '|' + Row + '|';
    K := Pos(Term,UpperCase(Row));
    If K = 0 Then Exit;
    Delete(Row,1,K+Length(Term)-1);
    Last := Pos('|',Row);
    If Last > 0 Then Result := Trim(Copy(Row,1,Last-1));
End;

Procedure ReadVariants;
Var
    Rows : TStringList;
    I, G, N : Integer;
    S, Key, V : String;
Begin
    Busy := True;
    SolderForm.VariantBox.Items.Clear;
    SolderForm.VariantBox.Items.Add(L('装配 · 基准板'));
    VariantIds.Clear;
    Changes.Clear;
    ChangeSet.Clear;
    BaseValues.Assign(ValuesList);
    BaseDefaults.Assign(DefaultsList);
    SelectedVariant := 0;
    G := 0;
    Rows := TStringList.Create;
    Try
        If (ProjectFile <> '') And FileExists(ProjectFile) Then
        Begin
            Rows.LoadFromFile(ProjectFile);
            For I := 0 To Rows.Count-1 Do
            Begin
                S := Trim(Rows.Strings[I]);
                If Copy(S,1,1) = '[' Then
                Begin
                    G := 0;
                    If Pos('[PROJECTVARIANT',UpperCase(S)) = 1 Then
                    Begin
                        G := SolderForm.VariantBox.Items.Add(S);
                        VariantIds.Add(S);
                    End;
                End
                Else If G > 0 Then
                Begin
                    N := Pos('=',S);
                    If N > 0 Then
                    Begin
                        Key := UpperCase(Copy(S,1,N-1));
                        V := Trim(Copy(S,N+1,Length(S)));
                        If Key = 'DESCRIPTION' Then SolderForm.VariantBox.Items.Strings[G] := V;
                        If Key = 'UNIQUEID' Then VariantIds.Strings[G-1] := V;
                        If (Copy(Key,1,9) = 'VARIATION') And (Key <> 'VARIATIONCOUNT') Then
                        Begin
                            Changes.Add(V);
                            ChangeSet.Add(IntToStr(G));
                        End;
                    End;
                End;
            End;
        End;
    Finally
        Rows.Free;
        SolderForm.VariantBox.ItemIndex := 0;
        SolderForm.VariantBox.Enabled := VariantIds.Count > 0;
        Busy := False;
    End;
End;

Procedure SetAssembly(G : Integer);
Var
    I, N, Unmatched : Integer;
    Row, KindValue, Name, SrcId : String;
Begin
    ValuesList.Assign(BaseValues);
    DefaultsList.Assign(BaseDefaults);
    SelectedVariant := G;
    HasUndo := False;
    Unmatched := 0;
    For I := 0 To Changes.Count-1 Do
        If ChangeSet.Strings[I] = IntToStr(G) Then
        Begin
            Row := Changes.Strings[I];
            N := RefList.IndexOf(ParamField(Row,'DESIGNATOR'));
            KindValue := ParamField(Row,'KIND');
            SrcId := UpperCase(ParamField(Row,'UNIQUEID'));
            If N >= 0 Then
                If (SrcId <> '') And (UpperCase(SourceIDs.Strings[N]) <> SrcId) Then N := -1;
            If KindValue <> '0' Then
            Begin
                If N < 0 Then Inc(Unmatched)
                Else If KindValue = '1' Then DefaultsList.Strings[N] := '2'
                Else If KindValue = '2' Then
                Begin
                    Name := ParamField(Row,'ALTERNATEPART');
                    If Name = '' Then Inc(Unmatched)
                    Else ValuesList.Strings[N] := L('替代 ') + Name;
                End
                Else Inc(Unmatched);
            End;
        End;
    If Unmatched > 0 Then
        SolderForm.HintLabel.Caption := L('未匹配变更 ') + IntToStr(Unmatched) + L(' 项，请核对变体 BOM')
    Else SolderForm.HintLabel.Caption := L('清单已切换，AD 当前变体和 3D 模型未改变');
End;
