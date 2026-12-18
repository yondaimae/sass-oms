export interface StorageProps {
    path: string;
    publicUrl: string;
    bucket: string;
    mimeType?: string;
    size?: number;
}

export class StorageEntity {
    constructor(private props: StorageProps) {}

    get path() { return this.props.path; }
    get publicUrl() { return this.props.publicUrl; }
    get bucket() { return this.props.bucket; }
    get mimeType() { return this.props.mimeType; }
    get size() { return this.props.size; }

    public static create(props: StorageProps): StorageEntity {
        return new StorageEntity(props);
    }

    public toJSON(): StorageProps {
        return {...this.props};
    }
}
