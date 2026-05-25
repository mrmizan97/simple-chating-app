import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
import { User } from './User.js';
import { Group } from './Group.js';

export const Message = sequelize.define('Message', {
    id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
    },
    senderId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Users', key: 'id' },
    },
    // For group messages
    groupId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'groups', key: 'id' },
    },
    // For direct/individual messages
    receiverId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'Users', key: 'id' },
    },
    content: {
        // Nullable so a voice/image-only message can be stored without a caption.
        type: DataTypes.TEXT,
        allowNull: true,
    },
    type: {
        type: DataTypes.ENUM('group', 'direct'),
        allowNull: false,
    },
    isRead: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
    },
    attachmentPath: {
        type: DataTypes.STRING(512),
        allowNull: true,
        defaultValue: null,
    },
    attachmentType: {
        type: DataTypes.ENUM('audio', 'image', 'file'),
        allowNull: true,
        defaultValue: null,
    },
    transcript: {
        // Whisper-generated transcript for audio messages.
        type: DataTypes.TEXT,
        allowNull: true,
        defaultValue: null,
    },
}, {
    tableName: 'messages',
    timestamps: true,
    validate: {
        eitherGroupOrReceiver() {
            if (!this.groupId && !this.receiverId) {
                throw new Error('Message must have either groupId or receiverId');
            }
            if (this.groupId && this.receiverId) {
                throw new Error('Message cannot have both groupId and receiverId');
            }
        },
        contentOrAttachment() {
            if (!this.content && !this.attachmentPath) {
                throw new Error('Message must have content or an attachment');
            }
        },
    }
});

// ─── Associations ─────────────────────────────────────────────────────────────
Message.belongsTo(User, { foreignKey: 'senderId', as: 'sender' });
Message.belongsTo(User, { foreignKey: 'receiverId', as: 'receiver' });
Message.belongsTo(Group, { foreignKey: 'groupId', as: 'group' });